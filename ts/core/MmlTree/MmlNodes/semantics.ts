/*************************************************************
 *
 *  Copyright (c) 2017-2026 The MathJax Consortium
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
 * @file  Implements the MmlSemantics, MmlAnnotation, and MmlAnnotationXML nodes
 *
 * @author dpvc@mathjax.org (Davide Cervone)
 */

import { PropertyList } from '../../Tree/Node.js';
import { AbstractMmlNode, AbstractMmlBaseNode } from '../MmlNode.js';

/*****************************************************************/
/**
 *  Implements the MmlMroot node class (subclass of AbstractMmlBaseNode)
 */

export class MmlSemantics extends AbstractMmlBaseNode {
  /**
   * @override
   */
  public static defaults: PropertyList = {
    ...AbstractMmlBaseNode.defaults,
    definitionUrl: null,
    encoding: null,
  };

  /**
   * @override
   */
  public get kind() {
    return 'semantics';
  }

  /**
   * <semantics> requires at least one node
   *
   * @override
   */
  public get arity() {
    return 1;
  }

  /**
   * Ignore <semantics> when looking for partent node
   *
   * @override
   */
  public get notParent() {
    return true;
  }

  /**
   * @override
   */
  public verifyChildren(options: PropertyList) {
    if (options.fixSemantics || options.removeAnnotations) {
      const first = this.childNodes[0];
      if (!first || first?.isKind('annotation-xml')) {
        const mi = this.factory.create('mrow');
        mi.parent = this;
        this.childNodes.unshift(mi);
      }
      if (options.removeAnnotations) {
        this.childNodes.splice(1, this.childNodes.length - 1);
      } else {
        for (let i = 0; i < this.childNodes.length; ++i) {
          while (!this.childNodes[i].isKind('annotation-xml')) {
            this.childNodes.splice(i, 1);
          }
        }
      }
    }
    super.verifyChildren(options);
  }
}

/*****************************************************************/
/**
 *  Implements the MmlMroot node class (subclass of AbstractMmlNode)
 */

export class MmlAnnotationXML extends AbstractMmlNode {
  /**
   * @override
   */
  public static defaults: PropertyList = {
    ...AbstractMmlNode.defaults,
    definitionUrl: null,
    encoding: null,
    cd: 'mathmlkeys',
    name: '',
    src: null,
  };

  /**
   * @override
   */
  public get kind() {
    return 'annotation-xml';
  }

  /**
   * @override
   */
  public verifyChildren(options: PropertyList) {
    if (!this.parent?.isKind('semantics')) {
      this.mError('MML/semanticsChild', [this.kind], options, true);
      return;
    }
    super.verifyChildren(options);
  }

  /**
   * Children are XMLNodes, so don't bother inheritting to them
   *
   * @override
   */
  protected setChildInheritedAttributes() {}
}

/*****************************************************************/
/**
 *  Implements the MmlMroot node class (subclass of MmlAnnotationXML)
 */

export class MmlAnnotation extends MmlAnnotationXML {
  /**
   * @override
   */
  public static defaults = {
    ...MmlAnnotationXML.defaults,
  };

  /**
   * Extra properties for this node
   */
  public properties = {
    isChars: true,
  };

  /**
   * @override
   */
  public get kind() {
    return 'annotation';
  }
}
