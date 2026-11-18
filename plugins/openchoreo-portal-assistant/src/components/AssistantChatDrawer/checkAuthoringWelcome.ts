import type {
  ChatScope,
  Experience,
  FactRetriever,
} from '../../api/PortalAssistantApi';
import { AGENT_UI_CATALOG_ID } from '../AgentUi/catalog';

/**
 * The first message of a check authoring chat, drawn by the drawer rather
 * than written by the agent: the same ReplyCard the agent sends, with
 * suggested questions to click and a box to type your own. A new check gets
 * a welcome that says what the assistant can do; "Edit with AI" gets an
 * intro naming the check, its current rule in plain words and questions
 * about changing it. The agent never sees this message — it gets the check
 * from the scope.
 */

/** Suggested questions under the welcome to a new check, before a level. */
export const NEW_CHECK_QUESTIONS = [
  'Which facts can I use?',
  'Help me write a security check',
  'Help me choose a check',
];

/**
 * The starting questions for each level, the same every time. The agent
 * offers the same ones under its own welcome (_NEW_WELCOME_CHOICES).
 */
export const LEVEL_QUESTIONS: Record<Experience, string[]> = {
  beginner: [
    'Help me understand security checks',
    'Guide me through creating my first check',
  ],
  intermediate: [
    'What security checks can I create?',
    'Show me how to write a check using available facts',
  ],
  expert: [
    'Show me available facts and operators',
    'Help me create a check using specific facts and conditions',
  ],
};

/**
 * Suggested questions under the intro to an edited check. The agent offers
 * the same three under its own welcome (_EDIT_WELCOME_CHOICES).
 */
export const EDIT_CHECK_QUESTIONS = [
  'Explain what this check tests',
  'Make this check stricter or add a condition',
  'Suggest ways to improve this check',
];

type Leaf = { fact: string; operator: string; value: unknown };

// Longest fact description used as a label; longer ones fall back to the
// fact name. Same as _LABEL_MAX in the agent's rule_view.py.
const LABEL_MAX = 48;

/** A rule's conditions when it is one flat "all" group (or a single "any"). */
function flatLeaves(ruleJson: string | undefined): Leaf[] | null {
  let rule: unknown;
  try {
    rule = JSON.parse(ruleJson ?? '');
  } catch {
    return null;
  }
  if (rule && typeof rule === 'object' && 'conditions' in rule) {
    rule = (rule as { conditions: unknown }).conditions;
  }
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
  const entries = Object.entries(rule);
  if (entries.length !== 1) return null;
  const [[joiner, group]] = entries;
  if ((joiner !== 'all' && joiner !== 'any') || !Array.isArray(group)) {
    return null;
  }
  if (joiner === 'any' && group.length > 1) return null; // rows read as "all of these"
  const flat = group.every(
    leaf =>
      leaf &&
      typeof leaf === 'object' &&
      typeof leaf.fact === 'string' &&
      typeof leaf.operator === 'string',
  );
  return flat ? (group as Leaf[]) : null;
}

const fmt = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(fmt).join(', ');
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
};

/** A condition's operator and value in plain words, e.g. "3 or more". */
function valueWords(operator: string, value: unknown): string {
  if (
    typeof value === 'boolean' &&
    (operator === 'equal' || operator === 'notEqual')
  ) {
    return value === (operator === 'equal') ? 'Yes' : 'No';
  }
  const v = fmt(value);
  const words: Record<string, string> = {
    equal: typeof value === 'number' ? `exactly ${v}` : v,
    notEqual: `not ${v}`,
    greaterThanInclusive: `${v} or more`,
    greaterThan: `more than ${v}`,
    lessThanInclusive: `${v} or less`,
    lessThan: `less than ${v}`,
    in: `one of ${v}`,
    notIn: `none of ${v}`,
    contains: `contains ${v}`,
    doesNotContain: `doesn't contain ${v}`,
  };
  return words[operator] ?? `${operator} ${v}`;
}

/** Fact name → its short description, from the facts forwarded with the chat. */
function factLabels(retrievers: FactRetriever[] | undefined) {
  const labels = new Map<string, string>();
  for (const retriever of retrievers ?? []) {
    for (const fact of retriever.facts ?? []) {
      const text = (fact.description ?? '')
        .split(':')[0]
        .trim()
        .replace(/\.$/, '');
      if (fact.name && text && text.length <= LABEL_MAX) {
        labels.set(fact.name, text);
      }
    }
  }
  return labels;
}

/** "githubRequiredApprovingReviewCount" → "Required approving review count". */
function humanize(fact: string): string {
  let words = fact.replace(/([a-z0-9])(?=[A-Z])/g, '$1 ').split(/\s+/);
  if (words.length > 1 && words[0].toLowerCase() === 'github') {
    words = words.slice(1);
  }
  const text = words.join(' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The rule as (label, value in words) lines, or null when it can't be
 * shown exactly. Mirrors rule_lines in the agent's rule_view.py, so the
 * intro reads like the agent's own cards.
 */
export function ruleLines(
  ruleJson: string | undefined,
  retrievers: FactRetriever[] | undefined,
): [string, string][] | null {
  const leaves = flatLeaves(ruleJson);
  if (!leaves || new Set(leaves.map(l => l.fact)).size !== leaves.length) {
    return null;
  }
  const labels = factLabels(retrievers);
  return leaves.map(({ fact, operator, value }) => [
    labels.get(fact) ?? humanize(fact),
    valueWords(operator, value),
  ]);
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** What the welcome to a new check says the assistant can do. */
const CAN_DO: [string, string][] = [
  ['Draft a check', 'From what you describe in plain words'],
  ['Find the right fact', 'Among the facts that are collected'],
  ['Test a draft', 'On a component, before anything is saved'],
  ['Save', 'Only when you click Save on the card'],
];

/** The welcome (new check) or intro (edited check) as A2UI messages. */
export function checkAuthoringWelcome(scope: ChatScope): unknown[] {
  const editing = !!scope.checkId;
  const rows = editing
    ? ruleLines(scope.currentRule, scope.availableFactRetrievers) ?? []
    : CAN_DO;
  const lines = rows.map(([label, value], i) => ({
    id: `line_${i}`,
    component: 'ReplyLine',
    label,
    value,
  }));
  const sections =
    lines.length > 0
      ? [
          {
            id: 'section',
            component: 'ReplySection',
            label: editing ? 'Current rule' : 'What I can do',
            lines: lines.map(line => line.id),
          },
        ]
      : [];
  let questions = NEW_CHECK_QUESTIONS;
  if (editing) questions = EDIT_CHECK_QUESTIONS;
  else if (scope.experience) questions = LEVEL_QUESTIONS[scope.experience];
  const choices = questions.map((question, i) => ({
    id: `choice_${i}`,
    component: 'PickRow',
    label: question,
    text: question,
    action: { event: { name: 'pick_choice', userMessage: question } },
  }));
  // Same text box as the agent's cards: what is typed is written to this
  // path and sent from it.
  const text = { '@path': '/reply/text' };
  const answer = {
    id: 'answer',
    component: 'AskField',
    placeholder: editing
      ? 'Or describe your own change'
      : 'Or describe the check you want',
    value: text,
    action: { event: { name: 'type_answer', userMessage: text } },
  };

  const root: Record<string, unknown> = {
    id: 'root',
    component: 'ReplyCard',
    title: editing ? 'Edit this check' : 'I can help you write checks',
    summary: editing
      ? [
          scope.checkDescription && sentence(scope.checkDescription.trim()),
          "I'll show you any change before it's saved.",
          'What would you like to change?',
        ]
          .filter(Boolean)
          .join(' ')
      : "Scorecards checks are rules every component is tested against, like “the default branch must be protected”. Each component's results show on its scorecard. What would you like to check?",
    sections: sections.map(section => section.id),
    choicesLabel: 'Try one of these',
    choices: choices.map(choice => choice.id),
    answer: [answer.id],
  };
  if (editing && scope.checkName) root.subtitle = scope.checkName;

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: editing ? 'check-edit-intro' : 'check-welcome',
        catalogId: AGENT_UI_CATALOG_ID,
        components: [root, ...sections, ...lines, ...choices, answer],
      },
    },
  ];
}
