type ScoreReading = Readonly<{
  value: number;
  at: number | null;
}>;
type EmptyScoreReading = Readonly<{
  value: 0;
  at: null;
}>;
type Score<Latest extends ScoreReading = ScoreReading, Peak extends ScoreReading = ScoreReading> = Readonly<{
  /**
   * Most recent estimate and its evaluation time in epoch milliseconds.
   * A passive observation, recovered upload or held batch can put this time
   * after lastActivityAt or endedAt. Neither activity timestamp measures evaluation time.
   */
  latest: Latest;
  /** Highest estimate this Session and when it occurred (epoch milliseconds). */
  peak: Peak;
}>;
type AssessmentScore = Score;
type AssessmentScores<T extends AssessmentScore> = Readonly<{
  /** How likely a person is operating the browser. */
  human: T;
  /** How likely any automation is. */
  automation: T;
  /** How likely an AI agent is (a kind of automation). */
  agent: T;
}>;
type Assessment$1 = Readonly<{
  state: "ready";
  scores: AssessmentScores<Score<Readonly<{
    value: number;
    at: number;
  }>>>;
}> | Readonly<{
  state: "pending";
  scores: AssessmentScores<Score<EmptyScoreReading>>;
}> | Readonly<{
  state: "denied";
  scores: AssessmentScores<Score<EmptyScoreReading, EmptyScoreReading>>;
}>;
type Assessment = Assessment$1 | Readonly<{
  state: "unavailable";
  scores: Readonly<Record<keyof Assessment$1["scores"], AssessmentScore>>;
}>;
/** A browser reading carries the Session it describes, even across a later binding change. */
type BrowserAssessment = (Extract<Assessment, {
  state: "ready" | "pending";
}> & Readonly<{
  sessionId: string;
}>) | (Extract<Assessment, {
  state: "denied" | "unavailable";
}> & Readonly<{
  sessionId: string | null;
}>);
/** Metadata for the browser's confirmed Session. */
type SwitchfrogSession = Readonly<{
  id: string;
  /** When the Session started, in epoch milliseconds. */
  startedAt: number;
}>;
type SwitchfrogStatus = "uninitialized" | "stopped" | "starting" | "collecting" | "failed";
type SwitchfrogEvents = {
  status: SwitchfrogStatus;
  session: SwitchfrogSession | null;
  assessment: BrowserAssessment;
};
type SwitchfrogOptions = {
  autoStart?: boolean;
  apiUrl?: string;
};
type Id = string | number;
type BrowserIdentity = Readonly<{
  userId: Id;
  accountId?: Id | null | undefined;
}>;
type FlushOptions = Readonly<{
  flushEvents?: boolean;
}>;
type TokenOptions = FlushOptions & Readonly<{
  forceRefresh?: boolean;
}>;
interface Switchfrog {
  init(publishableKey: string, options?: SwitchfrogOptions): Switchfrog;
  start(): void;
  stop(): void;
  close(): void;
  readonly status: SwitchfrogStatus;
  readonly session: SwitchfrogEvents["session"];
  readonly assessment: BrowserAssessment;
  on<K extends keyof SwitchfrogEvents>(eventName: K, listener: (value: SwitchfrogEvents[K], previous: SwitchfrogEvents[K] | null) => void): () => void;
  getSessionToken(options?: TokenOptions): Promise<string | null>;
  getAssessment(options?: FlushOptions): Promise<BrowserAssessment | null>;
  setIdentity(identity: BrowserIdentity): Promise<void>;
  resetIdentity(): Promise<void>;
  resetSession(): Promise<void>;
  readonly version: string;
  debug: boolean;
}
export type { BrowserAssessment as Assessment, AssessmentScore, BrowserIdentity, FlushOptions, Switchfrog, SwitchfrogEvents, SwitchfrogOptions, SwitchfrogSession, SwitchfrogStatus, TokenOptions };
