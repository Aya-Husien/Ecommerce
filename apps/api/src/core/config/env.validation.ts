import Joi from 'joi';

export const databaseEnvValidationSchema = Joi.object({
  DB_HOST: Joi.string().hostname().required(),
  DB_PORT: Joi.number().port().required(),
  DB_USERNAME: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
});

export const envValidationSchema = databaseEnvValidationSchema.append({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL_MINUTES: Joi.number().integer().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().positive().default(7),

  UPLOADS_DIR: Joi.string().default('uploads'),

  INVENTORY_URL: Joi.string().default('localhost:9090'),
});
