/*************************************************************
 *
 *  Copyright (c) 2018-2026 The MathJax Consortium
 *
 *  Licensed under the Apache License, Version 2.0 (the "License");
 *  you may not use this file except in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing, software
 *  distributed under the License is distributed on an "AS IS" BASIS,
 *  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *  See the License for the specific language governing permissions and
 *  limitations under the License.
 */

/**
 * @file Configuration file for the Physics package.
 *
 * @author v.sorge@mathjax.org (Volker Sorge)
 */

import { HandlerType, ConfigurationType } from '../HandlerTypes.js';
import { Configuration } from '../Configuration.js';
import { AutoOpen } from './PhysicsItems.js';
import './PhysicsMappings.js';
export { COMPONENT } from './__locales__/Component.js';

/**
 * The [tex]/physics option types.
 */
export type PHYSICS_OPTIONS = {
  physics: {
    italicdiff: boolean;
    arrowdel: boolean;
  };
};

/**
 * The [tex]/physics option defaults.
 */
const options: PHYSICS_OPTIONS = {
  physics: {
    italicdiff: false,
    arrowdel: false,
  },
};

/**
 * The configuration object for the `physics` package.
 */
export const PhysicsConfiguration = Configuration.create('physics', {
  [ConfigurationType.HANDLER]: {
    macro: [
      'Physics-automatic-bracing-macros',
      'Physics-vector-macros',
      'Physics-vector-mo',
      'Physics-vector-mi',
      'Physics-derivative-macros',
      'Physics-expressions-macros',
      'Physics-quick-quad-macros',
      'Physics-bra-ket-macros',
      'Physics-matrix-macros',
    ],
    [HandlerType.CHARACTER]: ['Physics-characters'],
    [HandlerType.ENVIRONMENT]: ['Physics-aux-envs'],
  },
  [ConfigurationType.ITEMS]: {
    [AutoOpen.prototype.kind]: AutoOpen,
  },
  [ConfigurationType.OPTIONS]: options,
  [ConfigurationType.DOMAIN]: 'physics',
});
