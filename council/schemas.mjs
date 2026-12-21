// Shapes of everything the council's models return. The SDK validates each
// response against these (structured outputs), so the orchestrator never
// parses free text.

import { z } from 'zod';

// Range is stated in the description and checked by scoresInRange(), not by
// the schema: numeric bounds are not something structured outputs promise to accept.
const score = z.number().describe('0 to 10');

export const Review = z.object({
  scores: z.object({
    functionality: score,
    mastery: score,
    quality: score,
    innovation: score,
  }),
  strongest: z.string().describe('What a judge would remember best, in one sentence.'),
  weakest: z.string().describe('What would cost the most points, in one sentence.'),
  proposals: z
    .array(
      z.object({
        id: z.string().describe('Short slug, unique within this review, e.g. "keyboard-beams".'),
        title: z.string(),
        criterion: z.enum(['functionality', 'mastery', 'quality', 'innovation']),
        rationale: z.string().describe('Why a contest judge would score this higher, with evidence from the code.'),
        files: z.array(z.string()).describe('Repository paths this would touch.'),
        size: z.enum(['small', 'medium']).describe('small: under ~60 changed lines; medium: under ~150.'),
      }),
    )
    .describe('Two to four concrete, independently shippable improvements, most valuable first.'),
});

export const Debate = z.object({
  critiques: z.array(
    z.object({
      proposalId: z.string(),
      verdict: z.enum(['keep', 'revise', 'drop']),
      reason: z.string(),
    }),
  ),
  missed: z.string().describe('The most important thing the other reviewer overlooked, or "none".'),
});

export const Verdict = z.object({
  chosen: z.array(z.string()).describe('Proposal ids to ship this round: one, or two if both are small and unrelated.'),
  reasoning: z.string().describe('Why these beat the alternatives, referring to the criteria and the debate.'),
  edits: z
    .array(
      z.object({
        path: z.string(),
        find: z.string().describe('Exact text that occurs exactly once in the current file. Empty string only when creating a new file.'),
        replace: z.string(),
      }),
    )
    .describe('Applied in order. To create a file, give an empty find and the whole file as replace.'),
  commitMessage: z.string().describe('Conventional commit subject line, e.g. "feat: ..." (max 72 characters).'),
  commitBody: z.string().describe('Two or three lines: what changed and why.'),
});

/** True when every score in a review is between 0 and 10. */
export function scoresInRange(review) {
  return Object.values(review.scores).every((v) => Number.isFinite(v) && v >= 0 && v <= 10);
}
