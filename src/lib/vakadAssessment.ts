export type VakadModality = 'V' | 'A' | 'K' | 'Ad';

export interface VakadQuestionOption {
  modality: VakadModality;
  text: string;
}

export interface VakadQuestion {
  id: number;
  prompt: string;
  options: [VakadQuestionOption, VakadQuestionOption, VakadQuestionOption, VakadQuestionOption];
}

export interface VakadAssessmentResult {
  summary: string;
  archetype: string;
  primary: VakadModality;
  secondary: VakadModality | null;
  counts: Record<VakadModality, number>;
  percentages: Record<VakadModality, number>;
  strengths: string;
}

export const VAKAD_MODALITY_META: Record<
  VakadModality,
  { name: string; shortLabel: string; description: string }
> = {
  V: {
    name: 'Visual',
    shortLabel: 'V · Visual',
    description: 'Learns best through diagrams, charts, written layouts, and clear visual cues.',
  },
  A: {
    name: 'Auditory',
    shortLabel: 'A · Auditory',
    description: 'Learns best through verbal briefings, active discussion, and spoken explanations.',
  },
  K: {
    name: 'Kinesthetic',
    shortLabel: 'K · Kinesthetic',
    description: 'Learns best through hands-on practice, real-world trials, and direct execution.',
  },
  Ad: {
    name: 'Auditory Digital',
    shortLabel: 'Ad · Logical / Systems',
    description: 'Learns best through structured logic, step-by-step reasoning, and data frameworks.',
  },
};

export const VAKAD_QUESTIONS: VakadQuestion[] = [
  {
    id: 1,
    prompt: 'When onboarding onto a new job role, how do you pick up responsibilities fastest?',
    options: [
      { modality: 'V', text: 'Reviewing flowcharts, process diagrams, and colour-coded checklists.' },
      { modality: 'A', text: 'Having a teammate walk me through the workflow verbally and asking questions.' },
      { modality: 'K', text: 'Jumping into a real sample task right away and learning by doing.' },
      { modality: 'Ad', text: 'Studying the standard operating procedures to understand the underlying rules.' },
    ],
  },
  {
    id: 2,
    prompt: 'When you need to remember key details from a client briefing, what helps most?',
    options: [
      { modality: 'K', text: 'Applying the notes immediately to build a quick draft or prototype.' },
      { modality: 'V', text: 'Sketching a quick visual map or highlighting key points on a page.' },
      { modality: 'Ad', text: 'Organizing the requirements into a numbered, logical sequence.' },
      { modality: 'A', text: 'Recapping the main points out loud with the team right after the call.' },
    ],
  },
  {
    id: 3,
    prompt: 'When explaining a complex idea to a colleague, you naturally tend to:',
    options: [
      { modality: 'A', text: 'Talk it through conversationally using relatable examples and clear tone.' },
      { modality: 'Ad', text: 'Lay out the criteria, cause-and-effect steps, and objective rationale.' },
      { modality: 'V', text: 'Draw a quick diagram on a whiteboard or share a clean slide deck.' },
      { modality: 'K', text: 'Demonstrate it live step-by-step so they can try it hands-on.' },
    ],
  },
  {
    id: 4,
    prompt: 'When troubleshooting a recurring workflow problem, what is your first instinct?',
    options: [
      { modality: 'Ad', text: 'Trace the process logically from input to output to isolate the root cause.' },
      { modality: 'K', text: 'Reproduce the issue hands-on and test practical fixes directly.' },
      { modality: 'V', text: 'Map out the timeline or compare side-by-side screenshots and dashboards.' },
      { modality: 'A', text: 'Discuss the symptoms with the people involved to hear what happened.' },
    ],
  },
  {
    id: 5,
    prompt: 'Which training format keeps you most engaged and attentive?',
    options: [
      { modality: 'K', text: 'Interactive workshops with live simulations and practical exercises.' },
      { modality: 'V', text: 'Well-designed presentations with visual case studies and infographics.' },
      { modality: 'A', text: 'Panel discussions, Q&A sessions, and peer group conversations.' },
      { modality: 'Ad', text: 'Structured manuals, analytical frameworks, and self-paced reference guides.' },
    ],
  },
  {
    id: 6,
    prompt: 'When preparing for an important presentation or review, how do you rehearse?',
    options: [
      { modality: 'V', text: 'Refine the slide layout and visualize how each section flows cleanly.' },
      { modality: 'A', text: 'Practice speaking the key messages aloud to fine-tune pacing and clarity.' },
      { modality: 'Ad', text: 'Check every figure, assumption, and logical transition in an outline.' },
      { modality: 'K', text: 'Run through the full demo and physical/screen transitions end-to-end.' },
    ],
  },
  {
    id: 7,
    prompt: 'When receiving feedback from a manager, which approach feels clearest to you?',
    options: [
      { modality: 'A', text: 'An open one-on-one conversation where we talk through expectations.' },
      { modality: 'V', text: 'Seeing annotated examples comparing the target standard with my draft.' },
      { modality: 'K', text: 'Working through a concrete adjustment together so I can feel the difference.' },
      { modality: 'Ad', text: 'Clear, structured criteria explaining the reasoning behind each improvement.' },
    ],
  },
  {
    id: 8,
    prompt: 'How do you usually plan a busy week with multiple competing priorities?',
    options: [
      { modality: 'Ad', text: 'Score tasks by urgency, dependencies, and impact in a structured matrix.' },
      { modality: 'V', text: 'Use a visual calendar, Kanban board, or colour-coded planner.' },
      { modality: 'K', text: 'Tackle the first tangible deliverable right away to build momentum.' },
      { modality: 'A', text: 'Sync verbally with teammates during a quick stand-up to align priorities.' },
    ],
  },
  {
    id: 9,
    prompt: 'When evaluating two different vendor tools or work methods, you focus most on:',
    options: [
      { modality: 'K', text: 'Testing both tools hands-on to feel how smoothly they work in practice.' },
      { modality: 'Ad', text: 'Comparing feature matrices, metrics, and logical trade-offs objectively.' },
      { modality: 'A', text: 'Hearing firsthand recommendations and reviews from experienced users.' },
      { modality: 'V', text: 'Inspecting the interface clarity, dashboards, and visual reporting.' },
    ],
  },
  {
    id: 10,
    prompt: 'What kind of team collaboration feels most energizing to you?',
    options: [
      { modality: 'V', text: 'Mapping ideas visually on a shared board so everyone sees the big picture.' },
      { modality: 'K', text: 'Rolling up sleeves together to build, test, and deliver something real.' },
      { modality: 'A', text: 'Lively brainstorming discussions where ideas bounce freely across the group.' },
      { modality: 'Ad', text: 'Designing clean systems, checklists, and clear decision frameworks together.' },
    ],
  },
];

const ARCHETYPE_MAP: Record<string, { label: string; strengths: string }> = {
  V: {
    label: 'Visual Planner',
    strengths: 'Quickly grasps big-picture layouts, visual workflows, dashboards, and clear documentation.',
  },
  'V/K': {
    label: 'Hands-on Learner',
    strengths: 'Combines strong visual comprehension with practical, action-oriented execution.',
  },
  'V/A': {
    label: 'Interactive Communicator',
    strengths: 'Connects visual clarity with persuasive verbal communication and team alignment.',
  },
  'V/Ad': {
    label: 'Structured Visual Analyst',
    strengths: 'Translates complex systems and data into clear visual plans and organized frameworks.',
  },
  A: {
    label: 'Verbal Collaborator',
    strengths: 'Absorbs spoken nuances quickly and excels in discussions, briefings, and client dialogue.',
  },
  'A/V': {
    label: 'Engaging Presenter',
    strengths: 'Pairs articulate verbal explanations with crisp visual storytelling for stakeholders.',
  },
  'A/K': {
    label: 'Coaching Facilitator',
    strengths: 'Learns and leads through lively conversation combined with active hands-on teamwork.',
  },
  'A/Ad': {
    label: 'Articulate Strategist',
    strengths: 'Blends clear verbal communication with structured reasoning and well-defined logic.',
  },
  K: {
    label: 'Hands-on Learner',
    strengths: 'Builds mastery rapidly through direct practice, real-world execution, and tangible results.',
  },
  'K/V': {
    label: 'Practical Demonstrator',
    strengths: 'Learns rapidly through action while using clear visual cues to guide quality.',
  },
  'K/A': {
    label: 'Active Team Builder',
    strengths: 'Energizes projects through hands-on execution and open, collaborative communication.',
  },
  'K/Ad': {
    label: 'Applied Problem Solver',
    strengths: 'Combines methodical troubleshooting with pragmatic, hands-on implementation.',
  },
  Ad: {
    label: 'Logical Systems Thinker',
    strengths: 'Thrives on clear frameworks, objective analysis, structured processes, and accuracy.',
  },
  'Ad/V': {
    label: 'Systems Architect',
    strengths: 'Synthesizes logical frameworks into clean visual blueprints and structured plans.',
  },
  'Ad/K': {
    label: 'Methodical Executor',
    strengths: 'Applies disciplined logical reasoning directly to practical, real-world deliverables.',
  },
  'Ad/A': {
    label: 'Analytical Communicator',
    strengths: 'Explains structured decisions clearly and engages thoughtfully in team discussions.',
  },
};

export function isValidVakadModality(value: unknown): value is VakadModality {
  return value === 'V' || value === 'A' || value === 'K' || value === 'Ad';
}

export function sanitizeVakadResult(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function calculateVakadAssessment(
  answers: Record<number, VakadModality>
): VakadAssessmentResult {
  const counts: Record<VakadModality, number> = { V: 0, A: 0, K: 0, Ad: 0 };

  for (const question of VAKAD_QUESTIONS) {
    const choice = answers[question.id];
    if (isValidVakadModality(choice)) {
      counts[choice] += 1;
    }
  }

  const totalAnswered = Math.max(1, counts.V + counts.A + counts.K + counts.Ad);

  const percentages: Record<VakadModality, number> = {
    V: Math.round((counts.V / totalAnswered) * 100),
    A: Math.round((counts.A / totalAnswered) * 100),
    K: Math.round((counts.K / totalAnswered) * 100),
    Ad: Math.round((counts.Ad / totalAnswered) * 100),
  };

  const modalityOrder: VakadModality[] = ['V', 'A', 'K', 'Ad'];
  const ranked = [...modalityOrder].sort((a, b) => {
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return modalityOrder.indexOf(a) - modalityOrder.indexOf(b);
  });

  const primary = ranked[0];
  const secondCandidate = ranked[1];

  const hasSecondary =
    counts[secondCandidate] >= 2 &&
    (counts[primary] - counts[secondCandidate] <= 2 || percentages[secondCandidate] >= 25);

  const secondary = hasSecondary ? secondCandidate : null;
  const comboKey = secondary ? `${primary}/${secondary}` : primary;
  const meta = ARCHETYPE_MAP[comboKey] || ARCHETYPE_MAP[primary];

  const primaryName = VAKAD_MODALITY_META[primary].name;
  const secondaryName = secondary ? VAKAD_MODALITY_META[secondary].name : null;

  const summary = secondaryName
    ? `${primaryName} / ${secondaryName} — ${meta.label}`
    : `${primaryName} — ${meta.label}`;

  return {
    summary,
    archetype: meta.label,
    primary,
    secondary,
    counts,
    percentages,
    strengths: meta.strengths,
  };
}
