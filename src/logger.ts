import { createLogger, format, transports } from 'winston';

const { printf, combine, colorize, timestamp, splat } = format;

const lineFormat = printf(({ level, message, timestamp }) => {
  return `[${timestamp}] ${level}: ${message}`;
});

const consoleFormat =
  process.env.NODE_ENV === 'production'
    ? combine(timestamp(), splat(), lineFormat)
    : combine(colorize(), timestamp(), splat(), lineFormat);

export const logger = createLogger({
  level: 'info',
  format: format.splat(),
  defaultMeta: { service: 'expenses-graphl' },
  transports: [
    new transports.File({ filename: 'error.log', level: 'error' }),
    new transports.File({ filename: 'combined.log' }),
    new transports.Console({
      format: consoleFormat,
      stderrLevels: process.env.MCP_USER_ID
        ? ['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']
        : [],
    }),
  ],
});
