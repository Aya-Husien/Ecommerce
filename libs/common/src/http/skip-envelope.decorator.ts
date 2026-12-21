import { SetMetadata } from '@nestjs/common';

export const SKIP_ENVELOPE = 'skipEnvelope';

/**
 * Returns the handler's result as it is, without the `{ data }` envelope.
 * For responses whose shape is fixed by something outside this API,
 * such as health checks read by Docker, Nginx and Prometheus.
 */
export const SkipEnvelope = () => SetMetadata(SKIP_ENVELOPE, true);
