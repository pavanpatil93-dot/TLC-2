import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AnimatedCounter,
  RevealOnScroll,
  ShimmerCard,
  Tilt3DCard,
} from '../src/components/ui/MotionPrimitives.js';

test('MotionPrimitives render cleanly in Node SSR without window/IntersectionObserver/matchMedia', () => {
  assert.equal(typeof (globalThis as { window?: unknown }).window, 'undefined');

  const tiltHtml = renderToStaticMarkup(
    React.createElement(
      Tilt3DCard,
      { className: 'rounded-2xl' },
      React.createElement('div', null, 'Solitaire Business Hub')
    )
  );
  assert.match(tiltHtml, /tlc-tilt-stage/);
  assert.match(tiltHtml, /tlc-tilt-card/);
  assert.match(tiltHtml, /tlc-tilt-sheen/);
  assert.match(tiltHtml, /Solitaire Business Hub/);

  const revealHtml = renderToStaticMarkup(
    React.createElement(
      RevealOnScroll,
      { delayMs: 120 },
      React.createElement('span', null, 'Kharadi Office')
    )
  );
  assert.match(revealHtml, /tlc-reveal--visible/);
  assert.match(revealHtml, /transition-delay:120ms/);
  assert.match(revealHtml, /Kharadi Office/);

  const counterHtml = renderToStaticMarkup(
    React.createElement(AnimatedCounter, { value: 969, suffix: '+' })
  );
  assert.match(counterHtml, /969\+/);

  const shimmerHtml = renderToStaticMarkup(React.createElement(ShimmerCard));
  assert.match(shimmerHtml, /tlc-shimmer-card/);
});

test('motion.css defines perspective, float/shimmer keyframes, and prefers-reduced-motion guard', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/motion.css'), 'utf8');
  assert.match(css, /perspective:\s*1000px/);
  assert.match(css, /@keyframes tlc-float/);
  assert.match(css, /@keyframes tlc-shimmer/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /animation:\s*none !important/);

  const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(indexCss, /@import "\.\/styles\/motion\.css"/);
});
