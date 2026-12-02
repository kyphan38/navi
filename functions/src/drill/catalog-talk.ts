// Drill types about people: comms, business and writing (split from catalog.ts to keep it small).
// Pure file: the root test suite imports it.

import type { DrillSpec } from './catalog.ts';

const LEVELS = ['easy', 'medium', 'hard'] as const;

export const TALK_DRILLS = {
  // ---------------------------------------------------------------- comms
  'three-audiences': {
    group: 'comms',
    levels: LEVELS,
    brief: `Explain one problem to three different people. Give a short technical situation.
Each round asks the learner to explain it to one person: a developer (detail), a manager (risk, impact, plan),
and someone who is not technical (plain words, what it means for customers).`,
    criteria: ['triage', 'comms'],
    topics: [
      'a failed deploy that was rolled back',
      'a security finding that needs a quick fix',
      'why a release must wait one day',
      'a cost increase in the cloud bill',
      'a slow payment API last night',
    ],
  },
  'say-no': {
    group: 'comms',
    levels: LEVELS,
    brief: `Say "no" or "not yet" well. Someone with more power asks for something risky. Each round the pressure grows.
The learner must protect the system and the business, give clear reasons, and offer a safer way forward.`,
    criteria: ['safety', 'comms'],
    topics: [
      'skip the Change Request to release today',
      'give a developer admin access in production',
      'turn off an alert because it is noisy',
      'deploy on Friday evening before a holiday',
      'share production data with a vendor by email',
    ],
  },
  clarify: {
    group: 'comms',
    levels: LEVELS,
    brief: `Make a vague request clear. Show a short, unclear ticket or chat message. Each round asks the learner
to find what is missing, ask the right questions, and agree on what "done" means before starting work.`,
    criteria: ['hypothesis', 'comms'],
    topics: [
      '"Make the pipeline faster"',
      '"We need SSO for the admin portal"',
      '"Fix the security findings this sprint"',
      '"Set up monitoring for the new service"',
      '"Reduce our AWS bill"',
    ],
  },
  feedback: {
    group: 'comms',
    levels: LEVELS,
    brief: `Give and take feedback. Show a short code review comment, a pull request or a teammate message.
Each round asks the learner to rewrite a comment so it is clear and kind, or to answer feedback they got
without being defensive.`,
    criteria: ['comms'],
    topics: [
      'a harsh code review comment on Terraform',
      'a junior teammate missed a deadline',
      'your manager says your updates are too long',
      'a senior engineer rejected your design',
      'a pull request with many small problems',
    ],
  },
  'status-update': {
    group: 'comms',
    levels: LEVELS,
    brief: `Write status updates during an incident or a long task. Give the situation as it changes.
Each round asks for a short update (3 lines): what is happening, the impact, the next step and when the next
update comes.`,
    criteria: ['triage', 'comms'],
    topics: [
      'payment errors at 2 in the morning',
      'a migration that is running late',
      'a security patch rollout across 40 services',
      'a vendor outage that hits card payments',
    ],
  },
  // PLAN-explain.md P3: explaining to people outside DevOps. The reader comes from drillStart (audience).
  'explain-translate': {
    group: 'comms',
    levels: LEVELS,
    brief: `Explain a DevOps problem to one person outside DevOps. Give a short technical situation (an alert, a pull request,
a failed pipeline or an incident) with a few realistic numbers, and say who the reader is and the channel (Slack, email or a call).
Each round asks for one part: open with the impact for this reader, swap the jargon for plain words, say if money and data
are safe when it is a payment problem, and end with what the reader must do and when the next update comes.
Score down every infra word this reader would not know, and every guessed fix time.`,
    criteria: ['triage', 'safety', 'comms'],
    topics: [
      'payment API timeouts after a deploy',
      'a TLS certificate expired at a card partner',
      'a staging pipeline fails because of a network limit',
      'a database failover caused a one-minute pause',
      'the cloud bill went up after a card promo',
      'a change freeze blocks a planned release',
      'reports show old balances because a database copy is behind',
      'a canary release found errors and was stopped',
    ],
  },
  'explain-pushback': {
    group: 'comms',
    levels: LEVELS,
    brief: `Hold your ground with a person outside DevOps who pushes back. Round 1: give a short technical situation and ask the learner
to explain it to the reader named in the brief. In each later round, that reader pushes back harder in their own words, as a short
quote: a banker asks if money is safe, a project manager asks to skip the change process, a QE lead says the bug is infra, an auditor
asks for proof of control. The learner must stay calm, answer in plain words, keep the facts right, and offer a safe next step.`,
    criteria: ['safety', 'comms'],
    topics: [
      'a project manager wants to skip the Change Request to hit a date',
      'a banker asks if failed payments charged customers twice',
      'a QE lead says the failing tests are an infra problem',
      'an auditor asks for proof that a hotfix was approved',
      'a manager asks why the cloud bill went up 30%',
      'business wants the release tonight during peak hours',
    ],
  },
  // ---------------------------------------------------------------- business
  'payment-case': {
    group: 'business',
    levels: LEVELS,
    brief: `A payment business case. A customer or the operations team reports a payment problem (charged but failed,
paid twice, stuck transfer). Each round asks what to check (idempotency, reconciliation, cut-off times,
logs) and how to fix it safely for the customer.`,
    criteria: ['triage', 'hypothesis', 'safety', 'comms'],
    topics: [
      'customer charged but the app says failed',
      'a transfer paid twice after a timeout',
      'a payment stuck after the daily cut-off time',
      'reconciliation report does not match',
      'refunds failing for one card network',
    ],
  },
  'business-impact': {
    group: 'business',
    levels: LEVELS,
    brief: `Measure business impact. Give the facts of an outage or a risk with a few numbers. Each round asks
the learner to estimate customers, money, compliance and reputation impact, and to say what to tell
the business.`,
    criteria: ['triage', 'comms'],
    topics: [
      'a 20 minute payment outage at lunch time',
      'a public S3 bucket found by a scanner',
      'a slow login page for one week',
      'a missed batch file to another bank',
    ],
  },
  // ---------------------------------------------------------------- writing
  postmortem: {
    group: 'writing',
    levels: LEVELS,
    brief: `Write a short postmortem. Give the facts of a finished incident in a few lines. Each round asks for one part:
summary, timeline, root cause, what went well, and actions with owners. Blameless: about systems, not people.`,
    criteria: ['hypothesis', 'comms', 'prevention'],
    topics: [
      'expired certificate took down card payments',
      'a config change filled the connection pool',
      'a deleted DNS record broke an internal API',
      'a bad IAM change blocked deployments',
    ],
  },
  'cr-risk': {
    group: 'writing',
    levels: LEVELS,
    brief: `Write the risk part of a Change Request. Describe a planned production change. Each round asks for one part:
what could go wrong, how bad it would be, how to test it, how to roll back, and how to tell people.`,
    criteria: ['safety', 'comms', 'prevention'],
    topics: [
      'upgrade the database engine version',
      'rotate the TLS certificate on the payment API',
      'change the security group of the core service',
      'move a service to a new AWS account',
    ],
  },
  prioritize: {
    group: 'writing',
    levels: LEVELS,
    brief: `Choose what to do first. Give 5-6 tasks with short facts and a week with time for only 3.
Each round asks the learner to rank, give reasons, and say what they will tell the people whose task waits.`,
    criteria: ['triage', 'comms'],
    topics: [
      'security findings, a release, a broken pipeline and a manager request',
      'on-call week with a migration due',
      'three teams asking for help at the same time',
    ],
  },
} as const satisfies Record<string, DrillSpec>;
