import type { Context } from "@opentelemetry/api";
import type { TestEnvironment } from "jest-environment-node";
/**
 * Wrap a test function so its body runs inside the test span, keeping its
 * arity: Jest passes a `done` callback only to functions that declare one.
 */
export declare function wrapTestFn(original: (...args: any[]) => any, ctx: Context): any;
export declare function wrapEnvironmentClass(BaseEnv: typeof TestEnvironment): any;
//# sourceMappingURL=wrapper.d.ts.map