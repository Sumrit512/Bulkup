import fs from 'fs/promises';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import { isMongoConnected } from '../config/db';
import { WhatsAppAuthModel } from '../models/WhatsAppAuth';

export type WhatsAppConnectionStatus =
  | 'idle'
  | 'initializing'
  | 'qr_ready'
  | 'connected'
  | 'logged_out'
  | 'error';

const dynamicImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string
) => Promise<any>;

const LOCAL_AUTH_DIR = path.resolve(process.cwd(), '.whatsapp_auth');

async function createMongoAuthState(baileys: any) {
  const { BufferJSON, initAuthCreds, proto } = baileys;

  const readDoc = async (key: string) => {
    const doc = await WhatsAppAuthModel.findOne({ key }).lean();
    if (!doc) return null;
    return JSON.parse(doc.data, BufferJSON.reviver);
  };

  const writeDoc = async (key: string, type: string, itemId: string, value: any) => {
    const serialized = JSON.stringify(value, BufferJSON.replacer);
    await WhatsAppAuthModel.updateOne(
      { key },
      { $set: { key, type, itemId, data: serialized } },
      { upsert: true }
    );
  };

  const creds = (await readDoc('creds')) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type: string, ids: string[]) => {
          const data: Record<string, any> = {};
          if (!ids.length) return data;
          const keys = ids.map((id) => `${type}:${id}`);
          const docs = await WhatsAppAuthModel.find({ key: { $in: keys } }).lean();
          const byId = new Map<string, string>();
          for (const d of docs) {
            byId.set(d.itemId, d.data);
          }

          for (const id of ids) {
            const raw = byId.get(id);
            if (!raw) continue;
            let value = JSON.parse(raw, BufferJSON.reviver);
            if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value !== null && value !== undefined) {
              data[id] = value;
            }
          }
          return data;
        },
        set: async (data: Record<string, Record<string, any>>) => {
          const ops: any[] = [];
          for (const category of Object.keys(data)) {
            const bucket = data[category];
            if (!bucket) continue;
            for (const id of Object.keys(bucket)) {
              const value = bucket[id];
              const key = `${category}:${id}`;
              if (value) {
                ops.push({
                  updateOne: {
                    filter: { key },
                    update: {
                      $set: {
                        key,
                        type: category,
                        itemId: id,
                        data: JSON.stringify(value, BufferJSON.replacer),
                      },
                    },
                    upsert: true,
                  },
                });
              } else {
                ops.push({
                  deleteOne: { filter: { key } },
                });
              }
            }
          }
          if (ops.length > 0) {
            await WhatsAppAuthModel.bulkWrite(ops, { ordered: false });
          }
        },
        clear: async () => {
          await WhatsAppAuthModel.deleteMany({ type: { $ne: 'creds' } });
        },
        list: async function* (type: string) {
          const docs = await WhatsAppAuthModel.find({ type }).lean();
          for (const doc of docs) {
            let value = JSON.parse(doc.data, BufferJSON.reviver);
            if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value !== null && value !== undefined) {
              yield [doc.itemId, value];
            }
          }
        },
        listIds: async function* (type: string) {
          const docs = await WhatsAppAuthModel.find({ type }).select('itemId').lean();
          for (const doc of docs) {
            yield doc.itemId;
          }
        },
      },
    },
    saveCreds: async () => {
      await writeDoc('creds', 'creds', 'creds', creds);
    },
  };
}

export class WhatsAppService {
  private static sock: any = null;
  private static status: WhatsAppConnectionStatus = 'idle';
  private static qrString: string | null = null;
  private static qrDataUrl: string | null = null;
  private static qrUpdatedAt: Date | null = null;
  private static connectedPhone: string | null = null;
  private static lastError: string | null = null;
  private static reconnectTimer: NodeJS.Timeout | null = null;
  private static isStopping = false;
  private static initPromise: Promise<void> | null = null;
  private static reconnectAttempts = 0;

  static getStatus() {
    return {
      status: this.status,
      connected: this.status === 'connected',
      connectedPhone: this.connectedPhone,
      hasQr: Boolean(this.qrDataUrl),
      qrDataUrl: this.qrDataUrl,
      qrUpdatedAt: this.qrUpdatedAt ? this.qrUpdatedAt.toISOString() : null,
      storage: isMongoConnected() ? 'mongodb' : 'local_file',
      lastError: this.lastError,
    };
  }

  static async init(forceRestart = false): Promise<void> {
    if (this.initPromise && !forceRestart) {
      return this.initPromise;
    }

    if (forceRestart) {
      await this.closeSocketOnly();
    }

    if (this.status === 'connected' && this.sock && !forceRestart) {
      return;
    }

    this.isStopping = false;
    this.initPromise = this._connect().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private static async _connect(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.status = 'initializing';
    this.lastError = null;

    try {
      const baileys = await dynamicImport('@whiskeysockets/baileys');
      const makeWASocket = baileys.default || baileys.makeWASocket;
      const { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState, Browsers } = baileys;

      const { state, saveCreds } = isMongoConnected()
        ? await createMongoAuthState(baileys)
        : await useMultiFileAuthState(LOCAL_AUTH_DIR);

      let version: [number, number, number] | undefined;
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest?.version;
      } catch {
        // Use Baileys bundled WA Web version if version lookup is offline
      }

      const sock = makeWASocket({
        auth: state,
        ...(version ? { version } : {}),
        browser: Browsers?.ubuntu ? Browsers.ubuntu('CartPool') : ['CartPool', 'Chrome', '1.0.0'],
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        markOnlineOnConnect: false,
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch (err: any) {
          console.warn('[WhatsApp] Failed saving creds:', err?.message || err);
        }
      });

      sock.ev.on('connection.update', async (update: any) => {
        if (this.sock !== sock) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.status = 'qr_ready';
          this.qrString = qr;
          this.qrUpdatedAt = new Date();
          this.connectedPhone = null;
          this.reconnectAttempts = 0;

          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
            if (process.env.NODE_ENV !== 'production') {
              const ascii = await QRCode.toString(qr, { type: 'terminal', small: true });
              console.log('\n📱 [WhatsApp OTP Link] Scan this QR code in WhatsApp -> Linked Devices (or open /api/whatsapp/qr):');
              console.log(ascii);
            } else {
              console.log('📱 [WhatsApp OTP Link] QR code ready! Open /api/whatsapp/qr to link your sender WhatsApp.');
            }
          } catch (qrErr: any) {
            console.warn('[WhatsApp] QR render error:', qrErr?.message);
          }
        }

        if (connection === 'open') {
          this.status = 'connected';
          this.qrString = null;
          this.qrDataUrl = null;
          this.qrUpdatedAt = null;
          this.lastError = null;
          this.reconnectAttempts = 0;
          const rawJid = sock.user?.id || '';
          this.connectedPhone = rawJid.split(':')[0].split('@')[0] || 'linked';
          console.log(`✅ [WhatsApp] Linked & ready to send OTPs from +${this.connectedPhone}`);
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const reasonMsg = lastDisconnect?.error?.message || `Code ${statusCode || 'unknown'}`;
          this.connectedPhone = null;

          if (this.isStopping) {
            this.status = 'idle';
            return;
          }

          if (statusCode === DisconnectReason?.loggedOut || statusCode === 401) {
            console.warn('⚠️ [WhatsApp] Session logged out. Clearing auth state and generating new QR...');
            this.status = 'logged_out';
            this.lastError = 'WhatsApp device unlinked / logged out.';
            this.sock = null;
            await this.clearStoredAuth();
            this.scheduleReconnect(1500);
            return;
          }

          if (statusCode === DisconnectReason?.restartRequired || statusCode === 515) {
            console.log('🔄 [WhatsApp] Restart required after pairing — reconnecting...');
            this.sock = null;
            this.scheduleReconnect(600);
            return;
          }

          this.lastError = reasonMsg;
          this.sock = null;
          const delayMs = Math.min(3000 * Math.pow(1.5, this.reconnectAttempts), 30000);
          this.reconnectAttempts += 1;
          console.warn(`[WhatsApp] Disconnected (${reasonMsg}). Reconnecting in ${Math.round(delayMs / 1000)}s...`);
          this.scheduleReconnect(delayMs);
        }
      });
    } catch (err: any) {
      this.status = 'error';
      this.lastError = err?.message || 'Failed to initialize WhatsApp client';
      console.error('[WhatsApp] Init error:', this.lastError);
    }
  }

  private static scheduleReconnect(delayMs: number) {
    if (this.isStopping || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.init(true).catch((e) => console.warn('[WhatsApp] Reconnect failed:', e?.message));
    }, delayMs);
  }

  private static async closeSocketOnly() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        this.sock.ev.removeAllListeners();
        this.sock.end(undefined);
      } catch {
        // ignore close errors
      }
      this.sock = null;
    }
  }

  static async clearStoredAuth() {
    if (isMongoConnected()) {
      await WhatsAppAuthModel.deleteMany({});
    }
    await fs.rm(LOCAL_AUTH_DIR, { recursive: true, force: true }).catch(() => {});
  }

  static async logoutAndRelink() {
    this.isStopping = true;
    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {
        // ignore if already closed
      }
    }
    await this.closeSocketOnly();
    await this.clearStoredAuth();
    this.connectedPhone = null;
    this.qrString = null;
    this.qrDataUrl = null;
    this.status = 'idle';
    this.isStopping = false;
    await this.init(true);
  }

  static async stop() {
    this.isStopping = true;
    await this.closeSocketOnly();
  }

  private static async waitUntilReady(timeoutMs = 6000): Promise<void> {
    if (this.status === 'idle') {
      this.init().catch(() => {});
    }
    const deadline = Date.now() + timeoutMs;
    while (
      Date.now() < deadline &&
      (this.status === 'idle' || this.status === 'initializing')
    ) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  /**
   * Send a 6-digit OTP to a normalized phone number (digits only, e.g. 919876543210).
   */
  static async sendOtp(
    phoneDigits: string,
    code: string
  ): Promise<{ sent: boolean; reason?: string }> {
    if (this.status === 'idle' || this.status === 'initializing') {
      await this.waitUntilReady(6000);
    }

    if (this.status !== 'connected' || !this.sock) {
      return {
        sent: false,
        reason: `WhatsApp sender status is '${this.status}'`,
      };
    }

    try {
      const jid = `${phoneDigits}@s.whatsapp.net`;
      const messageText = `🛒 *CartPool* login code: *${code}*\n\nValid for 5 minutes. Never share this code with anyone.`;
      await this.sock.sendMessage(jid, { text: messageText });
      return { sent: true };
    } catch (err: any) {
      console.error('[WhatsApp] Failed sending OTP:', err?.message || err);
      return {
        sent: false,
        reason: err?.message || 'WhatsApp send failed',
      };
    }
  }
}
