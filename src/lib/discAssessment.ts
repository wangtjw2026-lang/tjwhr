export type DiscTrait = 'D' | 'I' | 'S' | 'C';

export interface DiscQuestionOption {
  trait: DiscTrait;
  text: string;
}

export interface DiscQuestion {
  id: number;
  prompt: string;
  options: [DiscQuestionOption, DiscQuestionOption, DiscQuestionOption, DiscQuestionOption];
}

export interface DiscAssessmentResult {
  summary: string;
  archetype: string;
  primary: DiscTrait;
  secondary: DiscTrait | null;
  counts: Record<DiscTrait, number>;
  percentages: Record<DiscTrait, number>;
  strengths: string;
}

export const DISC_TRAIT_META: Record<
  DiscTrait,
  { name: string; shortLabel: string; description: string }
> = {
  D: {
    name: 'Dominance',
    shortLabel: 'D · Dominance',
    description: 'Direct, results-driven, decisive, and comfortable taking ownership of challenging goals.',
  },
  I: {
    name: 'Influence',
    shortLabel: 'I · Influence',
    description: 'Collaborative, persuasive, energetic, and effective at building rapport with people.',
  },
  S: {
    name: 'Steadiness',
    shortLabel: 'S · Steadiness',
    description: 'Dependable, calm, supportive, and consistent in maintaining smooth team workflows.',
  },
  C: {
    name: 'Conscientiousness',
    shortLabel: 'C · Conscientiousness',
    description: 'Analytical, detail-oriented, methodical, and committed to high accuracy and quality.',
  },
};

export const DISC_QUESTIONS: DiscQuestion[] = [
  {
    id: 1,
    prompt: 'When starting a brand-new project at work, which approach feels most natural to you?',
    options: [
      { trait: 'D', text: 'Define the target outcome quickly and push forward to hit milestones fast.' },
      { trait: 'I', text: 'Gather the team to brainstorm ideas and build excitement around the vision.' },
      { trait: 'S', text: 'Establish a steady, predictable schedule so everyone feels supported.' },
      { trait: 'C', text: 'Review all specifications, risks, and data thoroughly before taking action.' },
    ],
  },
  {
    id: 2,
    prompt: 'During a tense team meeting where opinions clash, you are most likely to:',
    options: [
      { trait: 'C', text: 'Bring objective facts and structured criteria to evaluate each option.' },
      { trait: 'D', text: 'Cut through the debate and recommend a decisive course of action.' },
      { trait: 'S', text: 'Listen calmly to all sides and help keep the discussion respectful and balanced.' },
      { trait: 'I', text: 'Reframe the conversation positively to keep morale high and align people.' },
    ],
  },
  {
    id: 3,
    prompt: 'Which type of work environment helps you perform at your very best?',
    options: [
      { trait: 'I', text: 'A lively, collaborative workspace with frequent interaction and recognition.' },
      { trait: 'S', text: 'A harmonious, stable team with clear roles and mutual trust.' },
      { trait: 'D', text: 'A fast-paced, goal-driven environment with autonomy to lead decisions.' },
      { trait: 'C', text: 'An organized, focused workspace with clear quality standards and accuracy.' },
    ],
  },
  {
    id: 4,
    prompt: 'When faced with a tight deadline and unexpected obstacles, how do you respond?',
    options: [
      { trait: 'S', text: 'Stay composed, prioritize steadily, and avoid unnecessary panic.' },
      { trait: 'C', text: 'Double-check root causes carefully so mistakes are not introduced under pressure.' },
      { trait: 'I', text: 'Rally colleagues together and keep energy high to solve it creatively.' },
      { trait: 'D', text: 'Take charge immediately, remove bottlenecks, and drive straight to completion.' },
    ],
  },
  {
    id: 5,
    prompt: 'How do colleagues most often describe your communication style?',
    options: [
      { trait: 'D', text: 'Direct, concise, and focused on bottom-line results.' },
      { trait: 'C', text: 'Precise, well-prepared, and backed by concrete details.' },
      { trait: 'I', text: 'Warm, expressive, and engaging in conversations or presentations.' },
      { trait: 'S', text: 'Patient, approachable, and genuinely attentive when others speak.' },
    ],
  },
  {
    id: 6,
    prompt: 'When learning a new software tool or workplace procedure, you prefer to:',
    options: [
      { trait: 'C', text: 'Read the documentation step-by-step to understand how every detail works.' },
      { trait: 'I', text: 'Walk through it interactively with a teammate and talk through examples.' },
      { trait: 'D', text: 'Jump straight in, test the main features, and figure out shortcuts quickly.' },
      { trait: 'S', text: 'Follow a guided walkthrough and practice at a comfortable, consistent pace.' },
    ],
  },
  {
    id: 7,
    prompt: 'What gives you the strongest sense of accomplishment at the end of a workweek?',
    options: [
      { trait: 'S', text: 'Knowing the team ran smoothly and colleagues could rely on my support.' },
      { trait: 'D', text: 'Exceeding ambitious targets and solving tough challenges decisively.' },
      { trait: 'C', text: 'Delivering error-free, thoroughly verified work that meets high standards.' },
      { trait: 'I', text: 'Building strong relationships and seeing people inspired by our collaboration.' },
    ],
  },
  {
    id: 8,
    prompt: 'When making an important workplace decision, what carries the most weight for you?',
    options: [
      { trait: 'I', text: 'How the decision energizes people and strengthens stakeholder buy-in.' },
      { trait: 'C', text: 'Logical analysis, verified numbers, and compliance with best practices.' },
      { trait: 'D', text: 'Speed, competitive advantage, and measurable business impact.' },
      { trait: 'S', text: 'Long-term stability and how fairly it affects the wider team.' },
    ],
  },
  {
    id: 9,
    prompt: 'When a coworker asks for help on a complex task, you naturally:',
    options: [
      { trait: 'C', text: 'Break down the problem systematically and check every detail with them.' },
      { trait: 'S', text: 'Offer patient, hands-on assistance until they feel confident moving forward.' },
      { trait: 'D', text: 'Pinpoint the fastest solution and help them execute it immediately.' },
      { trait: 'I', text: 'Encourage them enthusiastically and brainstorm fresh angles together.' },
    ],
  },
  {
    id: 10,
    prompt: 'Which kind of challenge drains your energy the most?',
    options: [
      { trait: 'D', text: 'Slow, indecisive processes with too little authority to act.' },
      { trait: 'I', text: 'Working completely alone on repetitive tasks with zero team interaction.' },
      { trait: 'S', text: 'Sudden, chaotic changes without clear explanation or transition time.' },
      { trait: 'C', text: 'Rushing out work with vague requirements and no time to verify accuracy.' },
    ],
  },
  {
    id: 11,
    prompt: 'When reviewing a proposal or report prepared by someone else, what do you notice first?',
    options: [
      { trait: 'C', text: 'Data accuracy, formatting consistency, and any logical gaps.' },
      { trait: 'D', text: 'Whether the executive summary and key recommendations are clear and actionable.' },
      { trait: 'I', text: 'How compelling the story is and how well it will resonate with the audience.' },
      { trait: 'S', text: 'Whether the timeline is realistic and considerate of everyone involved.' },
    ],
  },
  {
    id: 12,
    prompt: 'In a cross-functional team project, which role do you naturally step into?',
    options: [
      { trait: 'I', text: 'Connector — facilitating discussions, alignment, and stakeholder enthusiasm.' },
      { trait: 'D', text: 'Driver — setting clear accountability and keeping momentum toward the goal.' },
      { trait: 'S', text: 'Anchor — ensuring steady execution, follow-through, and team harmony.' },
      { trait: 'C', text: 'Analyst — safeguarding quality, structure, and technical precision.' },
    ],
  },
];

const ARCHETYPE_MAP: Record<string, { label: string; strengths: string }> = {
  D: {
    label: 'Decisive Driver',
    strengths: 'Direct leadership, fast problem-solving, and strong accountability for outcomes.',
  },
  'D/C': {
    label: 'Analytical Driver',
    strengths: 'Combines decisive execution with high analytical rigor and strategic precision.',
  },
  'D/I': {
    label: 'Results-Oriented Motivator',
    strengths: 'Energizes teams around ambitious goals with confidence and persuasive momentum.',
  },
  'D/S': {
    label: 'Determined Achiever',
    strengths: 'Pairs strong goal focus with steady persistence and practical follow-through.',
  },
  I: {
    label: 'Enthusiastic Communicator',
    strengths: 'Builds rapport effortlessly, inspires collaboration, and brings creative energy.',
  },
  'I/D': {
    label: 'Inspiring Persuader',
    strengths: 'Drives initiatives forward through charisma, optimism, and bold action.',
  },
  'I/S': {
    label: 'Warm Collaborator',
    strengths: 'Fosters inclusive team culture with empathy, approachability, and strong teamwork.',
  },
  'I/C': {
    label: 'Expressive Assessor',
    strengths: 'Balances engaging communication with thoughtful evaluation and quality focus.',
  },
  S: {
    label: 'Steady Supporter',
    strengths: 'Delivers dependable consistency, calm judgment, and reliable team collaboration.',
  },
  'S/C': {
    label: 'Careful Specialist',
    strengths: 'Maintains thorough, methodical accuracy with calm and dependable execution.',
  },
  'S/I': {
    label: 'Supportive Counselor',
    strengths: 'Strengthens relationships through active listening, warmth, and patient teamwork.',
  },
  'S/D': {
    label: 'Persistent Achiever',
    strengths: 'Combines calm resilience with steady determination to deliver complex commitments.',
  },
  C: {
    label: 'Analytical Perfectionist',
    strengths: 'Excels in structured analysis, compliance, accuracy, and high-quality standards.',
  },
  'C/D': {
    label: 'Strategic Architect',
    strengths: 'Applies sharp analytical thinking to make objective, results-focused decisions.',
  },
  'C/S': {
    label: 'Methodical Specialist',
    strengths: 'Provides disciplined precision, reliability, and well-organized process execution.',
  },
  'C/I': {
    label: 'Precision Communicator',
    strengths: 'Translates detailed analysis into clear, persuasive insights for stakeholders.',
  },
};

export function isValidDiscTrait(value: unknown): value is DiscTrait {
  return value === 'D' || value === 'I' || value === 'S' || value === 'C';
}

export function sanitizeDiscProfile(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function calculateDiscAssessment(
  answers: Record<number, DiscTrait>
): DiscAssessmentResult {
  const counts: Record<DiscTrait, number> = { D: 0, I: 0, S: 0, C: 0 };

  for (const question of DISC_QUESTIONS) {
    const choice = answers[question.id];
    if (isValidDiscTrait(choice)) {
      counts[choice] += 1;
    }
  }

  const totalAnswered = Math.max(
    1,
    counts.D + counts.I + counts.S + counts.C
  );

  const percentages: Record<DiscTrait, number> = {
    D: Math.round((counts.D / totalAnswered) * 100),
    I: Math.round((counts.I / totalAnswered) * 100),
    S: Math.round((counts.S / totalAnswered) * 100),
    C: Math.round((counts.C / totalAnswered) * 100),
  };

  const ranked = (['D', 'I', 'S', 'C'] as DiscTrait[]).sort((a, b) => {
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return a.localeCompare(b);
  });

  const primary = ranked[0];
  const secondCandidate = ranked[1];

  // Include secondary trait when it meaningfully complements the primary trait
  const hasSecondary =
    counts[secondCandidate] >= 2 &&
    (counts[primary] - counts[secondCandidate] <= 3 || percentages[secondCandidate] >= 25);

  const secondary = hasSecondary ? secondCandidate : null;
  const comboKey = secondary ? `${primary}/${secondary}` : primary;
  const meta = ARCHETYPE_MAP[comboKey] || ARCHETYPE_MAP[primary];

  const summary = secondary
    ? `High ${primary} / ${secondary} — ${meta.label}`
    : `High ${primary} — ${meta.label}`;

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
