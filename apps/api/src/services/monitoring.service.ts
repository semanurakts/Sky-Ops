export interface ApiRequestMetric {
  durationMs: number;
  statusCode: number;
  timestamp: string;
}

export interface RecentServiceError {
  code: string;
  statusCode: number;
  timestamp: string;
}

const MAX_REQUEST_SAMPLES = 100;
const MAX_RECENT_ERRORS = 20;

const processStartedAt = new Date();

let totalRequests = 0;
let totalServerErrors = 0;

const requestSamples: ApiRequestMetric[] = [];
const recentErrors: RecentServiceError[] = [];

export function recordApiRequest(
  durationMs: number,
  statusCode: number,
): void {
  const safeDuration = Number.isFinite(durationMs)
    ? Math.max(0, Number(durationMs.toFixed(2)))
    : 0;

  totalRequests++;

  const metric: ApiRequestMetric = {
    durationMs: safeDuration,
    statusCode,
    timestamp: new Date().toISOString(),
  };

  requestSamples.push(metric);

  if (requestSamples.length > MAX_REQUEST_SAMPLES) {
    requestSamples.shift();
  }

  if (statusCode >= 500) {
    totalServerErrors++;

    recordServiceError(
      `HTTP_${statusCode}`,
      statusCode,
    );
  }
}

export function recordServiceError(
  code: string,
  statusCode: number,
): void {
  recentErrors.unshift({
    code,
    statusCode,
    timestamp: new Date().toISOString(),
  });

  if (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.pop();
  }
}

export function getApiMonitoringMetrics() {
  const latestRequest =
    requestSamples[requestSamples.length - 1] ?? null;

  const averageResponseTime =
    requestSamples.length > 0
      ? requestSamples.reduce(
          (total, sample) => total + sample.durationMs,
          0,
        ) / requestSamples.length
      : 0;

  return {
    startedAt: processStartedAt.toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    totalRequests,
    totalServerErrors,
    averageResponseTimeMs: Number(
      averageResponseTime.toFixed(2),
    ),
    lastResponseTimeMs:
      latestRequest?.durationMs ?? null,
    lastRequestAt: latestRequest?.timestamp ?? null,
    recentErrors: recentErrors.map((error) => ({
      ...error,
    })),
  };
}