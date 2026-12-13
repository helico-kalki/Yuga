import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { tr } from '../lib/i18n';
import { useDocStore } from './store';
import type { WidgetElement } from './types';

type Patch = (patch: Partial<WidgetElement>) => void;

function commit(el: WidgetElement, onPatch: Patch | undefined, patch: Partial<WidgetElement>) {
  if (onPatch) onPatch(patch);
  else useDocStore.getState().updateElement(el.id, patch);
}

function ChoiceHead({
  question,
  onReset,
  children,
}: {
  question: string;
  onReset: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="w-choice-head">
      <div className="w-choice-q">{question}</div>
      <div className="w-choice-head-side">
        {children}
        <button
          type="button"
          className="w-choice-reset"
          onClick={onReset}
          title={tr('Neu starten')}
          aria-label={tr('Neu starten')}
        >
          <RotateCcw size={12} />
        </button>
      </div>
    </div>
  );
}

export function QuizView({
  el,
  onPatch,
}: {
  el: WidgetElement;
  onPatch?: Patch;
}) {
  const options = el.options ?? [];
  const correct = Math.min(el.quizCorrect ?? 0, Math.max(0, options.length - 1));
  const choice = el.quizChoice ?? -1;
  const answered = choice >= 0 && choice < options.length;
  const right = answered && choice === correct;
  const question = el.text?.trim() || tr('Frage');

  return (
    <div className="w-choice w-quiz" data-widget-hit>
      <ChoiceHead
        question={question}
        onReset={() => commit(el, onPatch, { quizChoice: -1 })}
      >
        <span className="w-choice-count">
          {answered ? (right ? tr('Richtig') : tr('Falsch')) : `${options.length} ${tr('Antworten')}`}
        </span>
      </ChoiceHead>
      <div className="w-choice-list">
        {options.map((option, index) => {
          const state = answered
            ? index === correct
              ? 'correct'
              : index === choice
                ? 'wrong'
                : 'muted'
            : index === choice
              ? 'picked'
              : '';
          return (
            <button
              key={`${index}-${option}`}
              type="button"
              className={`w-choice-option ${state}`}
              onClick={() =>
                !answered && commit(el, onPatch, { quizChoice: index })
              }
              disabled={answered}
            >
              <span className="w-choice-letter">
                {answered
                  ? index === correct
                    ? '✓'
                    : index === choice
                      ? '✕'
                      : String.fromCharCode(65 + index)
                  : String.fromCharCode(65 + index)}
              </span>
              <span className="w-choice-label">{option}</span>
            </button>
          );
        })}
        {!options.length && <div className="w-choice-empty">{tr('Keine Optionen')}</div>}
      </div>
      {answered && (
        <div className={`w-choice-result ${right ? 'right' : 'wrong'}`}>
          {right
            ? tr('Richtig!')
            : `${tr('Richtig ist:')} ${options[correct] ?? '—'}`}
        </div>
      )}
    </div>
  );
}

export function PollView({
  el,
  onPatch,
}: {
  el: WidgetElement;
  onPatch?: Patch;
}) {
  const options = el.options ?? [];
  const votes = el.pollVotes ?? [];
  const chosen = el.pollChoice ?? -1;
  const total = options.reduce(
    (sum, _option, index) => sum + Math.max(0, votes[index] ?? 0),
    0,
  );
  const question = el.text?.trim() || tr('Frage');

  const vote = (index: number) => {
    if (index === chosen) return;
    const next = options.map((_option, i) => Math.max(0, votes[i] ?? 0));
    if (chosen >= 0 && chosen < next.length) {
      next[chosen] = Math.max(0, next[chosen] - 1);
    }
    next[index] = (next[index] ?? 0) + 1;
    commit(el, onPatch, { pollVotes: next, pollChoice: index });
  };

  return (
    <div className="w-choice w-poll" data-widget-hit>
      <ChoiceHead
        question={question}
        onReset={() =>
          commit(el, onPatch, {
            pollVotes: options.map(() => 0),
            pollChoice: -1,
          })
        }
      >
        <span className="w-choice-count">
          {total} {tr('Stimmen')}
        </span>
      </ChoiceHead>
      <div className="w-choice-list">
        {options.map((option, index) => {
          const count = Math.max(0, votes[index] ?? 0);
          const percent = total ? Math.round((count / total) * 100) : 0;
          return (
            <button
              key={`${index}-${option}`}
              type="button"
              className={`w-choice-option w-poll-option${index === chosen ? ' picked' : ''}`}
              onClick={() => vote(index)}
              aria-pressed={index === chosen}
            >
              <span
                className="w-poll-bar"
                style={{ width: `${percent}%` }}
                aria-hidden="true"
              />
              <span className="w-choice-letter">
                {index === chosen ? '✓' : String.fromCharCode(65 + index)}
              </span>
              <span className="w-choice-label">{option}</span>
              <span className="w-poll-value">
                {percent}% <span className="w-poll-count">{count}</span>
              </span>
            </button>
          );
        })}
        {!options.length && <div className="w-choice-empty">{tr('Keine Optionen')}</div>}
      </div>
    </div>
  );
}
