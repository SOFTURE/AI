import { SpanStatusCode, type Exception, type SpanStatus } from "@opentelemetry/api";
import type { Span, SpanProcessor } from "@opentelemetry/sdk-trace";

import { describeError } from "../errors.js";
import { readErrorDetails } from "../logger.js";

// Query spans already reduce an error to its SQLSTATE (pg-queries.ts); their status stays as it is.
const PG_SCOPE = "@opentelemetry/instrumentation-pg";

/**
 * Applies `errorDetails: "label"` to the errors other libraries record on their own spans (Next.js records a failed
 * render's exception and puts its message in the span status). While label mode is on, a recorded exception keeps only
 * its type, its label and the app's top frames, as a logged error does, and an `ERROR` status carries the label of the
 * last error recorded on the span, or no message. In `full` mode spans are left as they are.
 */
export class SpanErrorDetailsProcessor implements SpanProcessor {
  onStart(span: Span): void {
    if (readErrorDetails() !== "label" || span.instrumentationScope.name === PG_SCOPE) {
      return;
    }
    let label: string | undefined;
    const recordException = span.recordException.bind(span);
    const setStatus = span.setStatus.bind(span);
    span.recordException = (exception: Exception, time) => {
      const described = describeError(exception, "label");
      if (exception instanceof Error) {
        label = described["exception.message"];
      }
      const stack = described["exception.stacktrace"];
      recordException(
        {
          name: described["exception.type"],
          message: described["exception.message"],
          ...(stack === undefined ? {} : { stack }),
        },
        time,
      );
    };
    span.setStatus = (status: SpanStatus) =>
      setStatus(
        status.code === SpanStatusCode.ERROR
          ? { code: SpanStatusCode.ERROR, ...(label === undefined ? {} : { message: label }) }
          : status,
      );
  }

  onEnd(): void {
    // Errors were rewritten as they were recorded.
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}
