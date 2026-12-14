/** @file Resolved config/trace fixtures built with the production resolver. */

import { resolve, trace, type Config, type Trace } from '../config/resolve.ts';
import type { Options, Series } from '../types.ts';

export function config(options: Options = {}): Config {
  return resolve(options);
}

export function line(series: Partial<Series> = {}): Trace {
  return trace({ name: 'S', color: '#f00', ...series }, 0, {});
}
