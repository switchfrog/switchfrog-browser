// ABOUTME: Checks the public v2 facade, correlated subscriptions and closed options at compile time.
import { loadSwitchfrog, type Switchfrog as BrowserSdk } from "../src/v2-loader";
declare const Switchfrog: BrowserSdk;
const loaded: Promise<BrowserSdk | null> = loadSwitchfrog({
  src: "https://example.test/my-script.js",
  nonce: "fixture",
});
void loaded;
import type {
  Assessment,
  SwitchfrogStatus,
  SwitchfrogOptions,
  SwitchfrogSession,
} from "../src/v2-loader";
// @ts-expect-error SwitchfrogOptions is the single init options type.
import type { InitOptions } from "../src/v2-loader";
void (null as unknown as InitOptions);
// @ts-expect-error Server API results are exported by @switchfrog/server.
import type { AssessmentResult } from "../src/v2-loader";
void (null as unknown as AssessmentResult);
// @ts-expect-error Only Switchfrog is a public runtime export.
import { init } from "../src/v2-loader";
// @ts-expect-error The renamed options type has no compatibility alias.
import type { EndpointBlocksOptions } from "../src/v2-loader";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
type PublicFacadeKeys = Assert<
  Equal<
    keyof typeof Switchfrog,
    | "close"
    | "debug"
    | "assessment"
    | "getAssessment"
    | "getSessionToken"
    | "init"
    | "on"
    | "resetIdentity"
    | "resetSession"
    | "session"
    | "setIdentity"
    | "start"
    | "status"
    | "stop"
    | "version"
  >
>;
type InitReturn = Assert<Equal<ReturnType<typeof Switchfrog.init>, typeof Switchfrog>>;
type SessionResult = Assert<Equal<(typeof Switchfrog)["session"], SwitchfrogSession | null>>;
type SessionKeys = Assert<Equal<keyof SwitchfrogSession, "id" | "startedAt">>;
type StatusValues = Assert<
  Equal<SwitchfrogStatus, "uninitialized" | "stopped" | "starting" | "collecting" | "failed">
>;
type PublicAssertions = PublicFacadeKeys | InitReturn | SessionResult | SessionKeys | StatusValues;
const publicAssertions: PublicAssertions = true;
void publicAssertions;

function publicContracts(sdk: typeof Switchfrog, options: SwitchfrogOptions) {
  const initialized: typeof Switchfrog = Switchfrog.init("sf_pk_public_types", options);
  const start: void = Switchfrog.start();
  const stop: void = Switchfrog.stop();
  const close: void = Switchfrog.close();
  const paused: typeof Switchfrog = Switchfrog.init("sf_pk_public_types", { autoStart: false });
  const version: string = Switchfrog.version;
  const debugEnabled: boolean = Switchfrog.debug;
  Switchfrog.debug = true;
  const identity: Promise<void> = sdk.setIdentity({ userId: "user_public_types" });
  const workspace: Promise<void> = sdk.setIdentity({
    userId: "user_public_types",
    accountId: "account_public_types",
  });
  const clearWorkspace: Promise<void> = sdk.setIdentity({
    userId: "user_public_types",
    accountId: null,
  });
  const signedOut: Promise<void> = sdk.resetIdentity();
  const newSession: Promise<void> = sdk.resetSession();
  const session: SwitchfrogSession | null = sdk.session;
  const snapshot: Assessment = sdk.assessment;
  const assessment: Promise<Assessment | null> = sdk.getAssessment({ flushEvents: false });
  const token: Promise<string | null> = sdk.getSessionToken({
    forceRefresh: true,
    flushEvents: true,
  });
  void [
    initialized,
    start,
    stop,
    close,
    paused,
    version,
    debugEnabled,
    identity,
    workspace,
    clearWorkspace,
  ];
  void [signedOut, newSession, session, snapshot, assessment, token];

  const unsubscribe: () => void = sdk.on("assessment", (state, previous) => {
    const preceding: Assessment | null = previous;
    const value: number = state.scores.automation.latest.value;
    const peakAt: number | null = state.scores.agent.peak.at;
    const score: Assessment["scores"]["agent"] = state.scores.agent;
    const assessment: Assessment = state;
    if (state.state === "ready") {
      const sessionId: string = state.sessionId;
      const latestAt: number = state.scores.human.latest.at;
      // @ts-expect-error Ready guarantees latest times only.
      const readyPeakAt: number = state.scores.human.peak.at;
      // @ts-expect-error Score readings are readonly.
      state.scores.agent.latest.at = latestAt;
      void [readyPeakAt, sessionId];
    } else if (state.state === "pending" || state.state === "denied") {
      const latest: Readonly<{ value: 0; at: null }> = state.scores.human.latest;
      void latest;
    }
    void peakAt;
    void score;
    void [assessment, preceding];
    // @ts-expect-error Customer notifications expose scores through latest and peak.
    state.current;
    // @ts-expect-error Customer notifications have no legacy category object.
    state.categories;
    // @ts-expect-error Evaluation times belong to each latest score.
    state.evaluatedAt;
    // @ts-expect-error Scores have no bare value.
    state.scores.automation.value;
    // @ts-expect-error Customer notifications contain no transport revision.
    state.revision = value;
    // @ts-expect-error Agent is a separate score in the customer result.
    state.scores.automation.agent;
  });
  const unsubscribeSession: () => void = sdk.on("session", (session, previous) => {
    const snapshot: SwitchfrogSession | null = session;
    const preceding: SwitchfrogSession | null = previous;
    if (snapshot) {
      const id: string = snapshot.id;
      const startedAt: number = snapshot.startedAt;
      void [id, startedAt, preceding];
      // @ts-expect-error Session metadata excludes credentials.
      snapshot.token;
    }
  });
  void unsubscribeSession;
  // @ts-expect-error Session notifications carry a Session snapshot or null.
  sdk.on("session", (sessionToken: string) => sessionToken);
  // @ts-expect-error Consent controls init and stop, not subscriptions.
  sdk.on("consent", () => {});
  // @ts-expect-error Workflow outcomes are configured through workflows.onResult.
  sdk.on("workflowResult", () => {});
  // @ts-expect-error Unknown event names are not public subscriptions.
  sdk.on("available", () => {});
  // @ts-expect-error Raw capture delivery is not a customer event.
  sdk.on("capture", () => {});
  // @ts-expect-error Only the assessment event is supported.
  sdk.on("detection", () => {});
  // @ts-expect-error The retired named subscription is absent.
  sdk.onDetection(() => {});
  const unsubscribeStatus: () => void = sdk.on("status", (status, previous) => {
    const current: SwitchfrogStatus = status;
    const before: SwitchfrogStatus | null = previous;
    void [current, before];
  });
  void unsubscribeStatus;
  // @ts-expect-error Teardown is close().
  sdk.destroy();
  // @ts-expect-error Status is getter-only.
  sdk.status = "failed";
  // @ts-expect-error Null identifiers require the explicit reset operation.
  sdk.setIdentity(null);
  // @ts-expect-error The facade has no reset alias.
  Switchfrog.reset();
  // @ts-expect-error A workspace cannot identify a Session by itself.
  sdk.setIdentity({ accountId: "account" });
  // @ts-expect-error Only reads offer an explicit flush.
  sdk.setIdentity({ userId: "user" }, { flushEvents: true });
  // @ts-expect-error The SDK selects the final batch during reset.
  sdk.resetSession({ flushEvents: true });
  // @ts-expect-error Identity uses setIdentity.
  sdk.identify({ userId: "user_public_types" });
  // @ts-expect-error Consent controls init and stop.
  sdk.optIn();
  // @ts-expect-error Consent controls init and stop.
  sdk.optOut();
  // @ts-expect-error Session metadata is a property.
  sdk.getSession();
  // @ts-expect-error Session metadata is a property.
  sdk.getSessionId();
  // @ts-expect-error Assessment snapshots are a property.
  sdk.getDetectionSnapshot();
  // @ts-expect-error Feature diagnostics are available through Switchfrog.debug.
  sdk.getFeatures();
  // @ts-expect-error Batching is private host configuration.
  options.flushDelayMs;
  // @ts-expect-error Client diagnostics are private.
  sdk._debug;
  // @ts-expect-error Session snapshots are getter-only.
  sdk.session = null;
  // @ts-expect-error Assessment snapshots are getter-only.
  sdk.assessment = snapshot;
  // @ts-expect-error Browser declarations require a non-null user identifier when provided.
  sdk.setIdentity({ userId: null });
  // @ts-expect-error Browser declarations require a user or account field.
  sdk.setIdentity({});
  return unsubscribe;
}
void publicContracts;

const checkedOptions: Assert<Equal<keyof SwitchfrogOptions, "apiUrl" | "autoStart">> = true;
void checkedOptions;
// @ts-expect-error API bases are strings.
Switchfrog.init("sf_pk_types", { apiUrl: new URL("https://proxy.example/") });
// @ts-expect-error Legacy endpoint loader argument has been removed.
loadSwitchfrog({ endpoint: "https://cdn.example/" });
// @ts-expect-error Rejected tokens are never passed to the SDK.
Switchfrog.getSessionToken({ rejectedToken: "old" });
// @ts-expect-error Only the token read supports forced confirmation.
Switchfrog.getAssessment({ forceRefresh: true });
