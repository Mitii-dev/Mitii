import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ApprovalCard } from '../src/renderer/chat/ApprovalCard.js';

describe('ApprovalCard clarification layout', () => {
  it('shows context, the real question, recommended first, and custom input last', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalCard, {
        suspension: {
          runId: 'run-card',
          kind: 'clarification_required',
          clarificationPrompt: 'What should I fix?',
          clarificationContext: ['The ask does not name a file.'],
          clarificationOptions: [
            { id: 'outcome:act', label: 'Make a targeted change' },
            {
              id: 'outcome:investigate',
              label: 'Investigate first',
              recommended: true,
              reason: 'No target is named.',
            },
          ],
        },
        onApprove: () => undefined,
        onDeny: () => undefined,
        onClarify: () => undefined,
        onContinue: () => undefined,
        onStop: () => undefined,
      }),
    );

    expect(html).toContain('The ask does not name a file.');
    expect(html).toContain('What should I fix?');
    expect(html).not.toContain('Pick a scope below to continue.');
    expect(html.indexOf('Investigate first')).toBeLessThan(
      html.indexOf('Make a targeted change'),
    );
    expect(html).toContain('Recommended');
    expect(html).toContain('No target is named.');
    expect(html.indexOf('Make a targeted change')).toBeLessThan(
      html.indexOf('Type your answer'),
    );
  });
});
