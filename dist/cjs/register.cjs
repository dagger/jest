'use strict';

var requireInTheMiddle = require('require-in-the-middle');
var node_util = require('node:util');
var exporterTraceOtlpProto = require('@opentelemetry/exporter-trace-otlp-proto');
var sdkNode = require('@opentelemetry/sdk-node');
var sdkTraceBase = require('@opentelemetry/sdk-trace-base');
var opentelemetry = require('@opentelemetry/api');
var contextAsyncHooks = require('@opentelemetry/context-async-hooks');
var core = require('@opentelemetry/core');
var apiLogs = require('@opentelemetry/api-logs');
var incubating = require('@opentelemetry/semantic-conventions/incubating');

/******************************************************************************
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
***************************************************************************** */
/* global Reflect, Promise, SuppressedError, Symbol, Iterator */


function __awaiter(thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
}

typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
};

/**
 * Context manager to automatically add `TRACEPARENT` when using the dagger otel
 * instrumentation library.
 */
class DaggerContextManager extends contextAsyncHooks.AsyncLocalStorageContextManager {
    active() {
        const ctx = super.active();
        if (ctx === opentelemetry.ROOT_CONTEXT) {
            return opentelemetry.propagation.extract(opentelemetry.ROOT_CONTEXT, {
                traceparent: process.env.TRACEPARENT,
            });
        }
        return ctx;
    }
}

/**
 * Batch span processor scheduler delays.
 * We set it to 100ms so it's almost live.
 */
const NEARLY_IMMEDIATE = 100;
/**
 * Live span processor implementation.
 *
 * It's a BatchSpanProcessor whose on_start calls on_end on the underlying
 * SpanProcessor in order to send live telemetry.
 */
class LiveSpanProcessor extends sdkTraceBase.BatchSpanProcessor {
    constructor(exporter, config) {
        if (!config) {
            config = {
                scheduledDelayMillis: NEARLY_IMMEDIATE,
            };
        }
        if (config?.scheduledDelayMillis === undefined) {
            config.scheduledDelayMillis = NEARLY_IMMEDIATE;
        }
        super(exporter, config);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    onStart(_span, _parentContext) {
        this.onEnd(_span);
    }
}

function isOtelEnabled() {
    if (!Object.keys(process.env).some((key) => key.startsWith("OTEL_"))) {
        return false;
    }
    return core.getBooleanFromEnv("OTEL_SDK_DISABLED") !== true;
}

/**
 * OtelSDK is a wrapper around the NodeSDK that simplifies the instanciation
 * of the client when using dagger.
 *
 * This automatically add the right context manager and live span processor.
 */
class OtelSDK {
    _otelSDK;
    constructor(sdkOrInstrumentations) {
        if (sdkOrInstrumentations instanceof sdkNode.NodeSDK) {
            this._otelSDK = sdkOrInstrumentations;
        }
        else {
            const exporter = new exporterTraceOtlpProto.OTLPTraceExporter();
            let spanProcessor;
            if (process.env.OTEL_EXPORTER_OTLP_TRACES_LIVE !== undefined) {
                spanProcessor = new LiveSpanProcessor(exporter);
            }
            else {
                spanProcessor = new sdkTraceBase.BatchSpanProcessor(exporter, {
                    scheduledDelayMillis: NEARLY_IMMEDIATE,
                });
            }
            this._otelSDK = new sdkNode.NodeSDK({
                instrumentations: sdkOrInstrumentations,
                contextManager: new DaggerContextManager(),
                spanProcessors: [spanProcessor],
            });
        }
    }
    sdk() {
        return this._otelSDK;
    }
    /**
     * Start the otel SDK.
     */
    start() {
        if (isOtelEnabled() === true) {
            this._otelSDK.start();
        }
    }
    /**
     * Start the otel SDK.
     *
     * @deprecated please use `start`
     */
    initiliaze() {
        this.start();
    }
    /**
     * Shutdown the otel SDK, this will also flush traces
     * before closing the client.
     */
    async shutdown() {
        try {
            if (isOtelEnabled() === true) {
                await this._otelSDK.shutdown();
            }
        }
        catch {
            // Silently fail if otelSDK shutdown fails
            console.warn("failed to shutdown otel sdk");
        }
    }
    /**
     * Shutdown the otel SDK, this will also flush traces
     * before closing the client.
     *
     * @deprecated please use `shutdown`
     */
    async close() {
        await this.shutdown();
    }
}

__prepareLogExporterEnv();
const JEST_ROOT_BLOCK_NAME = "ROOT_DESCRIBE_BLOCK";
const ATTR_UI_BOUNDARY = "dagger.io/ui.boundary";
const STDIO_STREAM_ATTR = "stdio.stream";
const STDIO_STREAM_STDOUT = 1;
const STDIO_STREAM_STDERR = 2;
const __PATCHED_CONSOLE_METHOD = Symbol.for("dagger.io/jest.console.telemetry");
let __emittingConsoleTelemetry = false;
function __prepareLogExporterEnv() {
    var _a;
    if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
        __setEnvIfUnset("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", __logEndpoint(process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT));
    }
    __setEnvIfUnset("OTEL_EXPORTER_OTLP_LOGS_PROTOCOL", (_a = process.env.OTEL_EXPORTER_OTLP_TRACES_PROTOCOL) !== null && _a !== void 0 ? _a : process.env.OTEL_EXPORTER_OTLP_PROTOCOL);
}
function __setEnvIfUnset(name, value) {
    if (process.env[name] === undefined && value !== undefined) {
        process.env[name] = value;
    }
}
function __logEndpoint(endpoint) {
    const logEndpoint = endpoint === null || endpoint === void 0 ? void 0 : endpoint.replace(/\/v1\/traces\/?$/, "/v1/logs");
    return logEndpoint !== endpoint ? logEndpoint : undefined;
}
/**
 * One OpenTelemetry SDK per process. Jest builds an environment per test
 * file, in the same worker process; the SDK registers global providers, which
 * can only be registered once, so starting and shutting one down per file
 * left every file after the first exporting through a provider that was
 * already shut down. Instead the SDK starts once, each file flushes what it
 * recorded when it finishes, and the process shuts the SDK down on its way
 * out.
 */
let __otelSDK;
function __startOtelSDK() {
    if (__otelSDK) {
        return;
    }
    __otelSDK = new OtelSDK();
    __otelSDK.start();
    process.once("beforeExit", () => {
        void (__otelSDK === null || __otelSDK === void 0 ? void 0 : __otelSDK.shutdown());
    });
}
function __forceFlush(provider) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        const target = (_d = (_b = (_a = provider === null || provider === void 0 ? void 0 : provider.getDelegate) === null || _a === void 0 ? void 0 : _a.call(provider)) !== null && _b !== void 0 ? _b : (_c = provider === null || provider === void 0 ? void 0 : provider._getDelegate) === null || _c === void 0 ? void 0 : _c.call(provider)) !== null && _d !== void 0 ? _d : provider;
        if (target && typeof target.forceFlush === "function") {
            yield target.forceFlush();
        }
    });
}
function __flushOtel() {
    return __awaiter(this, void 0, void 0, function* () {
        yield Promise.all([
            __forceFlush(opentelemetry.trace.getTracerProvider()),
            __forceFlush(apiLogs.logs.getLoggerProvider()),
        ]);
    });
}
/**
 * Wrap a test function so its body runs inside the test span, keeping its
 * arity: Jest passes a `done` callback only to functions that declare one.
 */
function wrapTestFn(original, ctx) {
    const wrapped = function wrappedTestFn(...args) {
        return opentelemetry.context.with(ctx, () => original.apply(this, args));
    };
    Object.defineProperty(wrapped, "length", { value: original.length });
    return wrapped;
}
function __tracer() {
    return opentelemetry.trace.getTracer("dagger.io/jest");
}
function __logger() {
    return apiLogs.logs.getLogger("dagger.io/jest");
}
function __consoleTypeStream(type) {
    if (type === "error" || type === "warn") {
        return "stderr";
    }
    if (type === "debug" || type === "info" || type === "log") {
        return "stdout";
    }
    return undefined;
}
function __emitConsoleTelemetry(stream, body) {
    if (__emittingConsoleTelemetry) {
        return;
    }
    __emittingConsoleTelemetry = true;
    try {
        __emitStdioTelemetry(opentelemetry.context.active(), stream, body);
    }
    finally {
        __emittingConsoleTelemetry = false;
    }
}
function __emitStdioTelemetry(logContext, stream, body) {
    const activeSpan = opentelemetry.trace.getSpan(logContext);
    if (!activeSpan || !opentelemetry.isSpanContextValid(activeSpan.spanContext())) {
        return;
    }
    try {
        __logger().emit({
            timestamp: Date.now(),
            observedTimestamp: Date.now(),
            severityNumber: stream === "stderr" ? apiLogs.SeverityNumber.ERROR : apiLogs.SeverityNumber.INFO,
            severityText: stream === "stderr" ? "ERROR" : "INFO",
            body,
            attributes: {
                [STDIO_STREAM_ATTR]: stream === "stderr" ? STDIO_STREAM_STDERR : STDIO_STREAM_STDOUT,
            },
            context: logContext,
        });
    }
    catch (_a) {
        // Do not let telemetry log emission affect the test run.
    }
}
function __formatErrorForLog(error) {
    return `${(error.stack || error.message || String(error)).trimEnd()}\n`;
}
// A function that take any jest environment and add otel instrumentation on existing tests.
function wrapEnvironmentClass(BaseEnv) {
    return class OtelJestEnvironment extends BaseEnv {
        /////
        // TestEnvironment override
        /////
        constructor(config, context) {
            super(config, context);
            this.__topLevelStatus = "success";
            this._blockSpanAndContextByBlock = new WeakMap();
            this._testSpanByTest = new WeakMap();
            this._originalFnByTest = new WeakMap();
            /**
             * Save the test file to produce a root span for these tests named
             * after that file.
             */
            this.__testfile = context.testPath.substring(config.globalConfig.rootDir.length + 1);
        }
        /**
         * Start the otel SDK during the setup and
         * propagate symbol for correct context propagation.
         */
        setup() {
            const _super = Object.create(null, {
                setup: { get: () => super.setup }
            });
            return __awaiter(this, void 0, void 0, function* () {
                yield _super.setup.call(this);
                __startOtelSDK();
                // Bridge the OpenTelemetry API singleton into the Jest VM realm
                const apiKey = Symbol.for("opentelemetry.js.api.1");
                this.global[apiKey] = globalThis[apiKey];
                this.patchConsoleTelemetry();
                // Create a testspan and root context based on the test filename.
                this.__topLevelSpan = __tracer().startSpan(this.__testfile, {
                    attributes: {
                        [ATTR_UI_BOUNDARY]: true,
                        [incubating.ATTR_TEST_SUITE_NAME]: this.__testfile,
                        [incubating.ATTR_TEST_SUITE_RUN_STATUS]: incubating.TEST_SUITE_RUN_STATUS_VALUE_IN_PROGRESS,
                    },
                }, opentelemetry.context.active());
                this.__topLevelContext = opentelemetry.trace.setSpan(opentelemetry.context.active(), this.__topLevelSpan);
            });
        }
        /**
         * Handle Jest event to automatically instrument test.
         */
        handleTestEvent(event) {
            return __awaiter(this, void 0, void 0, function* () {
                var _a;
                // On test start, create a new span and wrap the test function inside
                // the test span context so any span created inside it will be correctly
                // nested.
                if (event.name === "test_start") {
                    this.patchConsoleTelemetry();
                    const ctx = this.getOrCreateContext(event.test.parent);
                    const testSpan = __tracer().startSpan(event.test.name, { attributes: this.testSpanAttributes(event.test) }, ctx);
                    this._testSpanByTest.set(event.test, testSpan);
                    // Wrap the test function so any spans created in the test body are children
                    // of the test span
                    if (event.test && typeof event.test.fn === "function") {
                        if (!this._originalFnByTest.has(event.test)) {
                            this._originalFnByTest.set(event.test, event.test.fn);
                        }
                        const original = this._originalFnByTest.get(event.test);
                        // Activate the test span for the duration of the test body.
                        event.test.fn = wrapTestFn(original, opentelemetry.trace.setSpan(ctx, testSpan));
                    }
                }
                // On test end, record potential error, close span and set back
                // the original function.
                if (event.name === "test_done") {
                    const span = this._testSpanByTest.get(event.test);
                    if (span) {
                        const hasErrors = ((_a = event.test) === null || _a === void 0 ? void 0 : _a.errors) && event.test.errors.length > 0;
                        if (hasErrors) {
                            span.setAttribute(incubating.ATTR_TEST_CASE_RESULT_STATUS, incubating.TEST_CASE_RESULT_STATUS_VALUE_FAIL);
                            const testContext = opentelemetry.trace.setSpan(opentelemetry.context.active(), span);
                            for (const error of event.test.errors) {
                                const err = this.jestError(error);
                                if (err) {
                                    span.recordException(err);
                                    __emitStdioTelemetry(testContext, "stderr", __formatErrorForLog(err));
                                }
                            }
                            span.setStatus({
                                code: opentelemetry.SpanStatusCode.ERROR,
                                message: "test failed",
                            });
                            this.setParentAsFailed(event.test.parent);
                        }
                        else {
                            span.setAttribute(incubating.ATTR_TEST_CASE_RESULT_STATUS, incubating.TEST_CASE_RESULT_STATUS_VALUE_PASS);
                            span.setStatus({ code: opentelemetry.SpanStatusCode.OK });
                        }
                        span.end();
                        this._testSpanByTest.delete(event.test);
                    }
                    // Restore original test function (helps for retries or re-runs)
                    const original = this._originalFnByTest.get(event.test);
                    if (original) {
                        event.test.fn = original;
                        this._originalFnByTest.delete(event.test);
                    }
                }
                // A skipped or todo test gets test_start but never test_done: end its
                // span here, or it would stay running forever.
                if (event.name === "test_skip" || event.name === "test_todo") {
                    const span = this._testSpanByTest.get(event.test);
                    if (span) {
                        span.setAttribute(incubating.ATTR_TEST_CASE_RESULT_STATUS, event.name === "test_skip" ? "skipped" : "todo");
                        span.end();
                        this._testSpanByTest.delete(event.test);
                    }
                    const original = this._originalFnByTest.get(event.test);
                    if (original) {
                        event.test.fn = original;
                        this._originalFnByTest.delete(event.test);
                    }
                }
                // On block start, start a new span
                if (event.name === "run_describe_start" &&
                    event.describeBlock.name !== JEST_ROOT_BLOCK_NAME) {
                    const ctx = this.getOrCreateContext(event.describeBlock.parent);
                    const span = __tracer().startSpan(event.describeBlock.name, { attributes: this.testSuiteSpanAttributes(event.describeBlock) }, ctx);
                    this._blockSpanAndContextByBlock.set(event.describeBlock, {
                        span: span,
                        ctx: opentelemetry.trace.setSpan(ctx, span),
                        failed: false,
                    });
                }
                // On block end, close the block's span
                if (event.name === "run_describe_finish") {
                    const _parent = this._blockSpanAndContextByBlock.get(event.describeBlock);
                    if (_parent) {
                        const span = _parent.span;
                        span.setAttribute(incubating.ATTR_TEST_SUITE_RUN_STATUS, _parent.failed
                            ? incubating.TEST_SUITE_RUN_STATUS_VALUE_FAILURE
                            : incubating.TEST_SUITE_RUN_STATUS_VALUE_SUCCESS);
                        if (_parent.failed) {
                            span.setStatus({ code: opentelemetry.SpanStatusCode.ERROR });
                            this.setParentAsFailed(event.describeBlock.parent);
                        }
                        else {
                            span.setStatus({ code: opentelemetry.SpanStatusCode.OK });
                        }
                        span.end();
                        this._blockSpanAndContextByBlock.delete(event.describeBlock);
                    }
                }
            });
        }
        /**
         * End the file's span and flush what this file recorded.
         */
        teardown() {
            const _super = Object.create(null, {
                teardown: { get: () => super.teardown }
            });
            return __awaiter(this, void 0, void 0, function* () {
                var _a, _b, _c, _d;
                try {
                    // Set the status to ERROR if any of the test or test suite failed
                    // and close the top level root span.
                    (_a = this.__topLevelSpan) === null || _a === void 0 ? void 0 : _a.setAttribute(incubating.ATTR_TEST_SUITE_RUN_STATUS, this.__topLevelStatus === "failure"
                        ? incubating.TEST_SUITE_RUN_STATUS_VALUE_FAILURE
                        : incubating.TEST_SUITE_RUN_STATUS_VALUE_SUCCESS);
                    if (this.__topLevelStatus === "failure") {
                        (_b = this.__topLevelSpan) === null || _b === void 0 ? void 0 : _b.setStatus({ code: opentelemetry.SpanStatusCode.ERROR });
                    }
                    else {
                        (_c = this.__topLevelSpan) === null || _c === void 0 ? void 0 : _c.setStatus({ code: opentelemetry.SpanStatusCode.OK });
                    }
                    (_d = this.__topLevelSpan) === null || _d === void 0 ? void 0 : _d.end();
                    yield __flushOtel();
                }
                catch (_e) {
                    console.warn("warning: failed to flush OTEL");
                }
                finally {
                    yield _super.teardown.call(this);
                }
            });
        }
        //////
        // Utility functions
        //////
        patchConsoleTelemetry() {
            const testConsole = this.global.console;
            if (!testConsole) {
                return;
            }
            if (this.patchBufferedConsole(testConsole)) {
                return;
            }
            if (this.patchJestConsole(testConsole)) {
                return;
            }
            this.patchConsoleMethod(testConsole, "debug", "stdout");
            this.patchConsoleMethod(testConsole, "info", "stdout");
            this.patchConsoleMethod(testConsole, "log", "stdout");
            this.patchConsoleMethod(testConsole, "warn", "stderr");
            this.patchConsoleMethod(testConsole, "error", "stderr");
        }
        patchBufferedConsole(testConsole) {
            const consoleCtor = testConsole.constructor;
            const current = consoleCtor === null || consoleCtor === void 0 ? void 0 : consoleCtor.write;
            if (!consoleCtor || typeof current !== "function") {
                return false;
            }
            if (current[__PATCHED_CONSOLE_METHOD]) {
                return true;
            }
            const patched = function patchedBufferedConsoleWrite(...args) {
                const [, type, message] = args;
                const stream = __consoleTypeStream(String(type));
                if (stream) {
                    __emitConsoleTelemetry(stream, `${typeof message === "string" ? message : node_util.format(message)}\n`);
                }
                return current.apply(this, args);
            };
            patched[__PATCHED_CONSOLE_METHOD] = true;
            consoleCtor.write = patched;
            return true;
        }
        patchJestConsole(testConsole) {
            let patched = false;
            patched = this.patchJestConsoleMethod(testConsole, "_log", "stdout") || patched;
            patched = this.patchJestConsoleMethod(testConsole, "_logError", "stderr") || patched;
            return patched;
        }
        patchJestConsoleMethod(testConsole, method, fallbackStream) {
            const current = testConsole[method];
            if (typeof current !== "function") {
                return false;
            }
            if (current[__PATCHED_CONSOLE_METHOD]) {
                return true;
            }
            const patched = function patchedJestConsoleMethod(...args) {
                var _a;
                const [type, message] = args;
                const stream = (_a = __consoleTypeStream(String(type))) !== null && _a !== void 0 ? _a : fallbackStream;
                __emitConsoleTelemetry(stream, `${typeof message === "string" ? message : node_util.format(message)}\n`);
                return current.apply(this, args);
            };
            patched[__PATCHED_CONSOLE_METHOD] = true;
            testConsole[method] = patched;
            return true;
        }
        patchConsoleMethod(testConsole, method, stream) {
            const current = testConsole[method];
            if (typeof current !== "function" || current[__PATCHED_CONSOLE_METHOD]) {
                return;
            }
            const original = current.bind(testConsole);
            const patched = ((...args) => {
                __emitConsoleTelemetry(stream, `${node_util.format(...args)}\n`);
                return original(...args);
            });
            patched[__PATCHED_CONSOLE_METHOD] = true;
            testConsole[method] = patched;
        }
        /**
         * Return the attributes for a Jest test case span.
         */
        testSpanAttributes(test) {
            return {
                [ATTR_UI_BOUNDARY]: true,
                [incubating.ATTR_TEST_CASE_NAME]: this.testCaseName(test),
                [incubating.ATTR_TEST_SUITE_NAME]: this.testSuiteName(test.parent),
            };
        }
        /**
         * Return the attributes for a Jest describe block span.
         */
        testSuiteSpanAttributes(block) {
            return {
                [ATTR_UI_BOUNDARY]: true,
                [incubating.ATTR_TEST_SUITE_NAME]: this.testSuiteName(block),
                [incubating.ATTR_TEST_SUITE_RUN_STATUS]: incubating.TEST_SUITE_RUN_STATUS_VALUE_IN_PROGRESS,
            };
        }
        /**
         * Return the fully qualified test case name.
         */
        testCaseName(test) {
            return `${this.testSuiteName(test.parent)}::${test.name}`;
        }
        /**
         * Return the fully qualified test suite name.
         */
        testSuiteName(block) {
            const names = [this.__testfile, ...this.describeBlockNames(block)];
            return names.join("::");
        }
        /**
         * Return describe block names from outermost to innermost.
         */
        describeBlockNames(block) {
            const names = [];
            let current = block;
            while (current && current.name !== JEST_ROOT_BLOCK_NAME) {
                names.unshift(current.name);
                current = current.parent;
            }
            return names;
        }
        /**
         * Unwrap a Jest Error that triggered a test failure.
         */
        jestError(error) {
            if (!error)
                return null;
            if (Array.isArray(error)) {
                const [original, asyncErr] = error;
                if (original === null || original === void 0 ? void 0 : original.stack)
                    return original;
                if (typeof original === "string")
                    return new Error(original);
                return asyncErr || new Error("Unknown Jest error");
            }
            if (typeof error === "string")
                return new Error(error);
            return error;
        }
        /**
         * Create a context or return the one inside the parent if available.
         * This simplify context management when creating span for block/test.
         */
        getOrCreateContext(parent) {
            var _a;
            // If no parent is detected, create a new context by calling context.active() that will
            // automatically add `TRACEPARENT` so it's correctly displayed on dagger cloud.
            if (!parent) {
                return this.__topLevelContext || opentelemetry.context.active();
            }
            const ctx = (_a = this._blockSpanAndContextByBlock.get(parent)) === null || _a === void 0 ? void 0 : _a.ctx;
            if (!ctx) {
                return this.__topLevelContext || opentelemetry.context.active();
            }
            return ctx;
        }
        /**
         * Set the parent block as failed so we propagate the error.
         */
        setParentAsFailed(parent) {
            this.__topLevelStatus = "failure";
            if (!parent) {
                return;
            }
            const _parent = this._blockSpanAndContextByBlock.get(parent);
            if (_parent) {
                _parent.failed = true;
                this._blockSpanAndContextByBlock.set(parent, _parent);
            }
        }
    };
}

// Hook Jest’s environments without editing jest.config.js
// We intercept the modules that Jest loads for its environment and return our wrapped class.
function wrapEnvironmentExports(origExports) {
    try {
        // CJS class export: module.exports = class TestEnvironment { ... }
        if (typeof origExports === "function") {
            return wrapEnvironmentClass(origExports);
        }
        // Named/default exports object
        if (origExports && typeof origExports === "object") {
            const out = Object.create(origExports);
            if (typeof origExports.default === "function") {
                out.default = wrapEnvironmentClass(origExports.default);
            }
            if (typeof origExports.TestEnvironment === "function") {
                out.TestEnvironment = wrapEnvironmentClass(origExports.TestEnvironment);
            }
            return out;
        }
    }
    catch (_a) {
        // fall through to original if wrapping fails
    }
    return origExports;
}
// Install hooks for both Node and JSDOM environments
new requireInTheMiddle.Hook(["jest-environment-node", "jest-environment-jsdom"], (exports) => {
    return wrapEnvironmentExports(exports);
});
//# sourceMappingURL=register.cjs.map
