import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Home from '../app/page';

describe('the website', () => {
  const html = renderToStaticMarkup(createElement(Home));
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  it('has a section of its own for each of the six features, in English', () => {
    for (const id of ['graph', 'git', 'kinds', 'prototypes', 'views', 'sdk']) expect(html).toContain(`<section id="${id}"`);
    expect(text).toContain('Content is a graph');
    expect(text).toContain('The whole workflow is git');
    expect(text).toContain('Types that extend types');
    expect(text).toContain('Build a page once');
    expect(text).toContain('Writes go to git. Reads never touch it');
    expect(text).toContain('The SDK is optional');
  });

  it('says that the views are served from an S3 bucket or from an ordinary API', () => {
    expect(text).toContain('Serve the views from an S3 bucket');
    expect(text).toContain('or from an ordinary API');
  });

  it('says more of the views: that they are cheap to serve, scale with the CDN and serve any number of readers', () => {
    expect(html).toContain('<section id="scale"');
    expect(text).toContain('Views cost almost nothing to serve');
    expect(text).toContain('and they scale almost without end');
    expect(text).toContain('Cost-efficient');
    expect(text).toContain('Scales with the CDN');
    expect(text).toContain('readers, as many as come');
  });

  it('says that the SDK is optional, shows a read without it, and names what it gives', () => {
    expect(text).toContain('The SDK is optional');
    expect(text).toContain('without the SDK: plain fetch, or any language');
    for (const benefit of ['Types.', 'The live publication, found for you.', 'A cache that is never wrong.', 'Fragments, put together.', 'Retries, and no half trees.', 'Previews.'])
      expect(text).toContain(benefit);
  });
});
