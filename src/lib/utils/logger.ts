import { format } from 'date-fns';
import { inspect } from 'util';

type LogLevel = 'error' | 'warn' | 'info' | 'debug';

interface LoggerOptions {
  level?: LogLevel;
  timestamp?: boolean;
  colors?: boolean;
}

class Logger {
  private level: LogLevel;
  private timestamp: boolean;
  private colors: boolean;

  constructor(options: LoggerOptions = {}) {
    this.level = options.level || 'info';
    this.timestamp = options.timestamp !== false;
    this.colors = options.colors !== false;
  }

  private getTimestamp(): string {
    return format(new Date(), 'yyyy-MM-dd HH:mm:ss');
  }

  private colorize(level: LogLevel, message: string): string {
    if (!this.colors) return message;

    const colors = {
      error: '\x1b[31m', // Red
      warn: '\x1b[33m',  // Yellow
      info: '\x1b[36m',  // Cyan
      debug: '\x1b[35m', // Magenta
      reset: '\x1b[0m',
    };

    return `${colors[level]}${message}${colors.reset}`;
  }

  private formatMessage(level: LogLevel, message: string, meta?: object): string {
    const parts: string[] = [];

    if (this.timestamp) {
      parts.push(`[${this.getTimestamp()}]`);
    }

    parts.push(this.colorize(level, `[${level.toUpperCase()}]`));

    if (typeof message === 'object') {
      parts.push(inspect(message, { depth: null, colors: this.colors }));
    } else {
      parts.push(message);
    }

    if (meta && Object.keys(meta).length > 0) {
      parts.push(inspect(meta, { depth: null, colors: this.colors }));
    }

    return parts.join(' ');
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['error', 'warn', 'info', 'debug'];
    const currentIndex = levels.indexOf(this.level);
    const targetIndex = levels.indexOf(level);
    return targetIndex <= currentIndex;
  }

  private log(level: LogLevel, message: string, meta?: object): void {
    if (!this.shouldLog(level)) return;

    const formattedMessage = this.formatMessage(level, message, meta);
    console.log(formattedMessage);
  }

  error(message: string, meta?: object): void {
    this.log('error', message, meta);
  }

  warn(message: string, meta?: object): void {
    this.log('warn', message, meta);
  }

  info(message: string, meta?: object): void {
    this.log('info', message, meta);
  }

  debug(message: string, meta?: object): void {
    this.log('debug', message, meta);
  }
}

const logger = new Logger({
  level: (process.env.LOG_LEVEL as LogLevel) || 'info',
  timestamp: true,
  colors: true,
});

export default logger;