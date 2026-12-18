import type { Finding } from '@foligraph/core';
import { Sign } from './Glyph';

/** What the checks say of something, without naming it again. */
export const Says = ({ list }: { list: Finding[] }) => (
  <>
    {list.map((f, i) => (
      <p key={i} className={`er ${f.severity}`}>
        <Sign name="alert" label={f.severity === 'error' ? 'Error' : 'Warning'} />
        {f.message.replace(/^(Content entry|View|Content type) "[^"]*":? ?/, '').replace(/^\w/, (c) => c.toUpperCase())}
      </p>
    ))}
  </>
);
