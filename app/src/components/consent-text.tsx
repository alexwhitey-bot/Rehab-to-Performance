// The consent wording, shown exactly as stored in the database.

import { Body, Heading } from '@/components/ui';

export function ConsentText({ blocks, fill }: {
  blocks: { heading?: string; body?: string; bullets?: string[] }[];
  fill: (text: string) => string;
}) {
  return (
    <>
      {blocks.map((b, i) => [
        b.heading ? <Heading key={`${i}h`}>{b.heading}</Heading> : null,
        ...(b.bullets ?? []).map((x, j) => <Body key={`${i}-${j}`}>{`•  ${fill(x)}`}</Body>),
        b.body ? <Body key={`${i}b`}>{fill(b.body)}</Body> : null,
      ])}
    </>
  );
}
