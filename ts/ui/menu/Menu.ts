/*************************************************************
 *
 *  Copyright (c) 2019-2026 The MathJax Consortium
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
 * @file  Implements a subclass of ContextMenu specific to MathJax
 *
 * @author dpvc@mathjax.org (Davide Cervone)
 */

import { mathjax } from '../../mathjax.js';

import { MathItem, STATE } from '../../core/MathItem.js';
import { OutputJax } from '../../core/OutputJax.js';
import { MathJax as MJX } from '../../components/global.js';
import { MathJaxObject as StartupObject } from '../../components/startup.js';
import { MathJaxObject as LoaderObject } from '../../components/loader.js';
import {
  OptionList,
  userOptions,
  defaultOptions,
  expandable,
  EXPANDABLE_LIST_OF,
} from '../../util/Options.js';
import { ExplorerMathItem, A11Y_OPTIONS } from '../../a11y/explorer.js';
import { SRE_OPTIONS } from '../../a11y/semantic-enrich.js';
import { InfoDialog } from '../dialog/InfoDialog.js';
import { CopyDialog } from '../dialog/CopyDialog.js';

import { SVG } from '../../output/svg.js';

import * as AnnotationMenu from './AnnotationMenu.js';
import { MJContextMenu } from './MJContextMenu.js';
import { RadioCompare } from './RadioCompare.js';
import { mjSlider } from './Slider.js';
import { MmlVisitor } from './MmlVisitor.js';
import { MenuMathDocument } from './MenuHandler.js';
import * as MenuUtil from './MenuUtil.js';
import { locales } from './locales.js';

import { Parser, Rule, CssStyles, Submenu } from './mj-context-menu.js';

import * as Aria from '../../a11y/aria/__locales__/Component.js';
import { Locale } from '../../util/Locale.js';
import { COMPONENT, localize } from './__locales__/Component.js';
export { COMPONENT };

/*==========================================================================*/

/**
 * The global MathJax object
 */
const MathJax = MJX as StartupObject & LoaderObject;

/**
 * The XML indentifiaction string
 */
const XMLDECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>';

/*==========================================================================*/

export type HTMLMATHITEM = MathItem<HTMLElement, Text, Document>;

export type JaxList = {
  [name: string]: OutputJax<HTMLElement, Text, Document>;
};

type A11Y = Partial<A11Y_OPTIONS['a11y']>;

type RENDERER = 'CHTML' | 'SVG';
type OVERFLOW =
  'Overflow' | 'Scroll' | 'Linebreak' | 'Scale' | 'Truncate' | 'Elide';
type ANNOTATION_DEFS = EXPANDABLE_LIST_OF<string[]>;

export type SETTINGS = {
  showSRE: boolean;
  showTex: boolean;
  texHints: boolean;
  semantics: boolean;
  zoom: string;
  zscale: string;
  renderer: RENDERER;
  locale: string;
  alt: boolean;
  cmd: boolean;
  ctrl: boolean;
  shift: boolean;
  scale: number;
  overflow: OVERFLOW;
  breakInline: boolean;
  autocollapse: boolean;
  collapsible: boolean;
  enrich: boolean;
  assistiveMml: boolean;
  brailleCode: SRE_OPTIONS['braille'];
};

/**
 * The various values that are stored in the menu
 */
export interface MenuSettings extends SETTINGS, A11Y {}

export type OPTIONS = {
  settings: MenuSettings;
  jax: JaxList;
  annotationTypes: ANNOTATION_DEFS;
};

const options: Omit<OPTIONS, 'settings'> & { settings: SETTINGS & A11Y } = {
  settings: {
    showSRE: false,
    showTex: false,
    texHints: true,
    semantics: false,
    zoom: 'NoZoom',
    zscale: '200%',
    renderer: 'CHTML',
    locale: Locale.current,
    alt: true,
    cmd: false,
    ctrl: false,
    shift: false,
    scale: 1,
    overflow: 'Scroll',
    breakInline: true,
    autocollapse: false,
    collapsible: false,
    enrich: true,
    assistiveMml: false,
    speech: true,
    braille: true,
    brailleCode: 'nemeth',
    brailleSpeech: false,
    brailleCombine: false,
    speechRules: 'clearspeak-default',
    roleDescription: 'math',
    inTabOrder: true,
    tabSelects: 'all',
    help: true,
  },
  jax: {
    CHTML: null,
    SVG: null,
  },
  annotationTypes: expandable({
    TeX: ['TeX', 'LaTeX', 'application/x-tex'],
    StarMath: ['StarMath 5.0'],
    Maple: ['Maple'],
    ContentMathML: ['MathML-Content', 'application/mathml-content+xml'],
    OpenMath: ['OpenMath'],
  }),
};

/*==========================================================================*/

/**
 * The Menu object that handles the MathJax contextual menu and its actions
 */
export class Menu {
  /**
   * The key for the localStorage for the menu settings
   */
  public static MENU_STORAGE = 'MathJax-Menu-Settings';

  /**
   * The key for the localStorage for the locale settings
   */
  public static LOCALE_STORAGE = 'MathJax-locale';

  /**
   * The options for the menu, including the default settings, the various output jax
   * and the list of annotation types and their encodings
   */
  public static OPTIONS = options;

  /**
   * The CSS to include in SVG images
   */
  public static SvgCss: string = [
    'svg a{fill:blue;stroke:blue}',
    '[data-mml-node="merror"]>g{fill:red;stroke:red}',
    '[data-mml-node="merror"]>rect[data-background]{fill:yellow;stroke:none}',
    '[data-frame],[data-line]{stroke-width:70px;fill:none}',
    '.mjx-dashed{stroke-dasharray:140}',
    '.mjx-dotted{stroke-linecap:round;stroke-dasharray:0,140}',
    'use[data-c]{stroke-width:3px}',
  ].join('\n');

  /**
   * The number of startup modules that are currently being loaded
   */
  protected static loading: number = 0;

  /**
   * Promises for the loading components
   */
  protected static loadingPromises: Map<string, Promise<void>> = new Map();

  /**
   * A promise that is resolved when all components are loaded
   */
  protected static _loadingPromise: Promise<void> = null;

  /**
   * Function used to resolve the _loadingPromise
   */
  protected static _loadingOK: () => void = null;
  /**
   * Function used to reject the _loadingPromise
   */
  protected static _loadingFailed: (err: Error) => void = null;

  /**
   * The options for this menu
   */
  public options: OptionList;

  /**
   * The current settings for this menu (the variables attached to the menu's pool)
   */
  public settings: MenuSettings = null;

  /**
   * The original settings (with page options factored in) for use with the reset command
   */
  public defaultSettings: MenuSettings = null;

  /**
   * The contextual menu object that is managed by this Menu
   */
  public menu: MJContextMenu = null;

  /**
   * The current element being explored
   */
  public current: HTMLElement = null;

  /**
   * A MathML serializer that has options corresponding to the menu settings
   */
  public MmlVisitor = new MmlVisitor<HTMLElement, Text, Document>();

  /**
   * The MathDocument in which we are working
   */
  protected document: MenuMathDocument;

  protected initialized: boolean = false;

  /**
   * Instances of the various output jax that we can switch to
   */
  protected jax: JaxList = {
    CHTML: null,
    SVG: null,
  };

  /**
   * The minium initial state for pending rerender requests (so final rerender gets the right start)
   */
  protected rerenderStart: number = STATE.LAST;

  /**
   * List of font extensions that were loaded via \require
   */
  public requiredExtensions: string[] = [];

  /**
   * @returns {boolean}   true when the menu is loading some component
   */
  public get isLoading(): boolean {
    return Menu.loading > 0;
  }

  /**
   * @returns {Promise}   A promise that is resolved when all pending loads are complete
   */
  public get loadingPromise(): Promise<void> {
    if (!this.isLoading) {
      return Promise.resolve();
    }
    if (!Menu._loadingPromise) {
      Menu._loadingPromise = new Promise<void>((ok, failed) => {
        Menu._loadingOK = ok;
        Menu._loadingFailed = failed;
      });
    }
    return Menu._loadingPromise;
  }

  /*======================================================================*/

  /**
   * The "About MathJax" info box
   */
  protected about() {
    const lines = [] as string[];
    //
    // Add the input and output jax and the document type
    //
    lines.push(
      localize(
        'About/InputJax',
        this.document.inputJax.map((jax) => jax.name).join(', ')
      ),
      localize('About/OutputJax', this.document.outputJax.name),
      localize('About/DocType', this.document.kind)
    );
    //
    // Add the loaded packages and their versions
    //
    if (MathJax && MathJax.loader) {
      lines.push('<hr/>' + localize('About/Modules'));
      const Package = MathJax._.components.package.Package;
      const versions = (MathJax as any).loader.versions;
      for (const name of Array.from(Package.packages.keys()).sort(
        this.sortPackages
      )) {
        const version = versions.get(Package.resolvePath(name));
        if (version) {
          lines.push(
            `&#xA0;&#xA0;&#xA0;&#xA0;${name} <mjx-v>(${version})</mjx-v>`
          );
        }
      }
    }
    //
    // Post the dialog
    //
    InfoDialog.post({
      title: 'MathJax <mjx-v>v' + mathjax.version + '</mjx-v>',
      message: lines.join('<br/>'),
      adaptor: this.document.adaptor,
      styles: {
        '.mjx-dialog': {
          'max-height': 'calc(min(20em, 85%))',
        },
        'mjx-dialog > div': {
          'white-space': 'nowrap',
        },
        'dialog.mjx-dialog-help > mjx-dialog > div': {
          'white-space': 'normal',
        },
        'mjx-v': {
          'font-size': '80%',
        },
      },
      extraNodes: [
        this.document.adaptor.node(
          'a',
          {
            href: 'https://www.mathjax.org',
            'data-drag': 'false',
            target: '_blank',
          },
          [this.document.adaptor.text('https://www.mathjax.org')]
        ),
      ],
    });
  }

  /**
   * Function to sort the package names
   *
   * @param {string} a   The first module name
   * @param {string} b   The second module name
   * @returns {number}   -1 of a < b, 1 if a > b
   */
  protected sortPackages(a: string, b: string): number {
    const [prefixA, rootA] = a.includes('/') ? a.split(/\//) : ['', a];
    const [prefixB, rootB] = b.includes('/') ? b.split(/\//) : ['', b];
    return prefixA === prefixB
      ? rootA < rootB
        ? -1
        : 1
      : prefixA.charAt(0) === '['
        ? prefixB.charAt(0) === '['
          ? prefixA < prefixB
            ? -1
            : 1
          : 1
        : prefixB.charAt(0) === '['
          ? -1
          : prefixA < prefixB
            ? -1
            : 1;
  }

  /**
   * The "MathJax Help" info box
   */
  protected help() {
    InfoDialog.post({
      title: localize('Help/Title'),
      message: localize('Help/Message'),
      adaptor: this.document.adaptor,
      extraNodes: [
        this.document.adaptor.node(
          'a',
          { href: 'https://www.mathjax.org', 'data-drag': 'none' },
          [this.document.adaptor.text('https://www.mathjax.org')]
        ),
      ],
    });
  }

  /**
   * The "Show As MathML" info box
   */
  protected mathMLCode() {
    CopyDialog.post({
      title: localize('Title/Mml'),
      message: this.menu.mathItem ? this.toMML(this.menu.mathItem) : '',
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As (original form)" info box
   */
  protected originalText() {
    CopyDialog.post({
      title: localize('Title/Source'),
      message: this.menu.mathItem?.math ?? '',
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As Annotation" info box
   */
  protected annotationBox() {
    CopyDialog.post({
      title: localize('Title/Annotation'),
      message: AnnotationMenu.annotation,
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As SVG Image" info box
   */
  public async svgImage() {
    CopyDialog.post({
      title: localize('Title/Svg'),
      message: await this.toSVG(this.menu.mathItem),
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As Speech Text" info box
   */
  protected speechText() {
    CopyDialog.post({
      title: localize('Title/Speech'),
      message: this.menu.mathItem?.outputData?.speech ?? '',
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As Braille Text" info box
   */
  protected brailleText() {
    CopyDialog.post({
      title: localize('Title/Braille'),
      message: this.menu.mathItem?.outputData?.braille ?? '',
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The "Show As Error Message" info box
   */
  protected errorMessage() {
    CopyDialog.post({
      title: localize('Title/Error'),
      message: this.menu.mathItem ? this.menu.errorMsg : '',
      adaptor: this.document.adaptor,
      code: true,
    });
  }

  /**
   * The info box for zoomed expressions
   */
  protected zoomBox() {
    let text = '';
    if (this.menu.mathItem) {
      const node = this.menu.mathItem.typesetRoot as HTMLElement;
      const size = this.document.adaptor.fontSize(node);
      const zoom = node.cloneNode(true) as HTMLElement;
      zoom.style.margin = '0';
      const scale = (size * parseFloat(this.settings.zscale)) / 100;
      text = `<div style="font-size: ${scale}px">${zoom.outerHTML}</div>`;
    }
    InfoDialog.post({
      title: localize('Title/Zoom'),
      message: text,
      adaptor: this.document.adaptor,
      styles: {
        'mjx-dialog > div': {
          padding: '1.8em',
        },
      },
    });
  }

  /*======================================================================*/

  /**
   * Accept options in addition to the MathDocument, and set up the menu based
   *  on the defaults, the passed options, and the user's saved settings.
   *
   * @param {MenuMathDocument} document   The MathDcument where this menu will post
   * @param {OptionList} options          The options for the menu
   * @override
   */
  constructor(document: MenuMathDocument, options: OptionList = {}) {
    this.document = document;
    this.options = userOptions(
      defaultOptions({}, (this.constructor as typeof Menu).OPTIONS),
      options
    );
    this.initSettings();
    this.mergeUserSettings();
    this.initMenu();
    this.applySettings();
    this.initialized = true;
  }

  /**
   * Set up the settings and jax objects, and transfer the output jax name and scale to the settings
   */
  protected initSettings() {
    this.settings = this.options.settings;
    this.settings.locale = MathJax.config.locale ?? Locale.current;
    this.document.options.sre.locale = this.settings.locale;
    this.jax = this.options.jax;
    const jax = this.document.outputJax;
    this.jax[jax.name] = jax;
    this.settings.renderer = jax.name as RENDERER;
    this.settings.scale = jax.options.scale;
    if (jax.options.displayOverflow) {
      this.settings.overflow =
        jax.options.displayOverflow.substring(0, 1).toUpperCase() +
        jax.options.displayOverflow.substring(1).toLowerCase();
    }
    this.settings.breakInline = jax.options.linebreaks?.inline;
    this.settings.brailleCode = this.document.options.sre.braille;
    this.defaultSettings = Object.assign(
      {},
      this.document.options.a11y,
      this.settings
    );
    this.setA11y({ roleDescription: this.settings.roleDescription });
  }

  /**
   * Create the menu object, attach the info boxes to it, and output any CSS needed for it
   */
  protected initMenu() {
    const parser = new Parser([
      ['contextMenu', MJContextMenu.fromJson.bind(MJContextMenu)],
      ['radioCompare', RadioCompare.fromJson.bind(RadioCompare)],
      ['slider', mjSlider.fromJson.bind(mjSlider)],
    ]);
    this.menu = parser.parse({
      type: 'contextMenu',
      id: 'MathJax_Menu',
      pool: [
        this.variable<boolean>('showSRE'),
        this.variable<boolean>('showTex'),
        this.variable<boolean>('texHints'),
        this.variable<boolean>('semantics'),
        this.variable<string>('zoom'),
        this.variable<string>('zscale'),
        this.variable<RENDERER>('renderer', (jax) => this.setRenderer(jax)),
        this.variable<OVERFLOW>('overflow', (overflow) =>
          this.setOverflow(overflow)
        ),
        this.variable<boolean>('breakInline', (breaks) =>
          this.setInlineBreaks(breaks)
        ),
        this.variable<boolean>('alt'),
        this.variable<boolean>('cmd'),
        this.variable<boolean>('ctrl'),
        this.variable<boolean>('shift'),
        this.variable<number>('scale', (scale) => this.setScale(scale)),
        this.a11yVar<boolean>('speech', (speech) => this.setSpeech(speech)),
        this.a11yVar<boolean>('braille', (braille) => this.setBraille(braille)),
        this.variable<string>('brailleCode', (code) =>
          this.setBrailleCode(code)
        ),
        this.a11yVar<boolean>('brailleSpeech', (speech) =>
          this.setBrailleSpeech(speech)
        ),
        this.a11yVar<boolean>('brailleCombine', (speech) =>
          this.setBrailleCombine(speech)
        ),
        this.a11yVar<string>('highlight', (value) => this.setHighlight(value)),
        this.a11yVar<string>('backgroundColor', (color) =>
          this.setColor('bg', color)
        ),
        this.a11yVar<string>('backgroundOpacity', (opacity) =>
          this.setColor('bg', null, opacity)
        ),
        this.a11yVar<string>('foregroundColor', (color) =>
          this.setColor('fg', color)
        ),
        this.a11yVar<string>('foregroundOpacity', (opacity) =>
          this.setColor('fg', null, opacity)
        ),
        this.a11yVar<boolean>('subtitles'),
        this.a11yVar<boolean>('viewBraille'),
        this.a11yVar<boolean>('voicing'),
        this.a11yVar<string>('roleDescription', () =>
          this.setRoleDescription()
        ),
        this.a11yVar<boolean>('help'),
        this.a11yVar<string>('locale', (locale) => this.setLocale(locale)),
        this.variable<string>('speechRules', (value) => {
          const sre = this.document.options.sre;
          const [domain, style] = value.split('-');
          sre.domain = domain as typeof sre.domain;
          sre.style = style as typeof sre.style;
          this.rerender(STATE.COMPILED);
        }),
        this.a11yVar<string>('magnification'),
        this.a11yVar<string>('magnify'),
        this.a11yVar<boolean>('treeColoring'),
        this.a11yVar<boolean>('infoType'),
        this.a11yVar<boolean>('infoRole'),
        this.a11yVar<boolean>('infoPrefix'),
        this.variable<boolean>('autocollapse'),
        this.variable<boolean>('collapsible', (collapse) =>
          this.setCollapsible(collapse)
        ),
        this.variable<boolean>('enrich', (enrich) =>
          this.setEnrichment(enrich)
        ),
        this.a11yVar<boolean>('inTabOrder', (tab) => this.setTabOrder(tab)),
        this.a11yVar<string>('tabSelects'),
        this.variable<boolean>('assistiveMml', (mml) =>
          this.setAssistiveMml(mml)
        ),
      ],
      items: [
        this.submenu('Show', [
          this.command('Show/MathMLcode', () => this.mathMLCode()),
          this.command('Show/Original', () => this.originalText()),
          this.rule(),
          this.command('Show/Speech', () => this.speechText(), {
            disabled: true,
          }),
          this.command('Show/Braille', () => this.brailleText(), {
            disabled: true,
          }),
          this.command('Show/SVG', () => this.svgImage(), {
            disabled: true,
          }),
          this.submenu('Show/Annotation'),
          this.rule(),
          this.command('Show/Error', () => this.errorMessage(), {
            disabled: true,
          }),
        ]),
        this.submenu('Copy', [
          this.command('Show/MathMLcode', () => this.copyMathML()),
          this.command('Show/Original', () => this.copyOriginal()),
          this.rule(),
          this.command('Show/Speech', () => this.copySpeechText(), {
            disabled: true,
          }),
          this.command('Show/Braille', () => this.copyBrailleText(), {
            disabled: true,
          }),
          this.command('Show/SVG', () => this.copySvgImage(), {
            disabled: true,
          }),
          this.submenu('Copy/Annotation'),
          this.rule(),
          this.command('Show/Error', () => this.copyErrorMessage(), {
            disabled: true,
          }),
        ]),
        this.rule(),
        this.submenu('Settings', [
          this.submenu(
            'Settings/Renderer',
            this.radioGroup('renderer', '.', ['CHTML', 'SVG'])
          ),
          this.submenu('Wide/Expressions', [
            this.radioGroup('overflow', 'Wide', [
              'Overflow',
              'Scroll',
              'Linebreak',
              'Scale',
              'Truncate',
              'Elide',
            ]),
            this.rule(),
            this.checkbox('Wide/BreakInline', 'breakInline'),
          ]),
          this.rule(),
          this.submenu('Settings/MathmlIncludes', [
            this.checkbox('MML/showSRE', 'showSRE'),
            this.checkbox('MML/showTex', 'showTex'),
            this.checkbox('MML/texHints', 'texHints'),
            this.checkbox('MML/semantics', 'semantics'),
          ]),
          this.rule(),
          this.submenu('Zoom/ZoomTrigger', [
            this.command('Zoom/ZoomNow', () => this.zoom(null, '')),
            this.rule(),
            this.radioGroup('zoom', 'Zoom', ['Click', 'DoubleClick', 'NoZoom']),
            this.rule(),
            this.label('Zoom/TriggerRequires'),
            this.checkbox(MenuUtil.isMac ? 'Zoom/Option' : 'Zoom/Alt', 'alt'),
            this.checkbox('Zoom/Command', 'cmd', {
              hidden: !MenuUtil.isMac,
            }),
            this.checkbox('Zoom/Control', 'ctrl', {
              hidden: MenuUtil.isMac,
            }),
            this.checkbox('Zoom/Shift', 'shift'),
          ]),
          this.submenu(
            'Zoom/ZoomFactor',
            this.radioGroup('zscale', '.', [
              '150%',
              '175%',
              '200%',
              '250%',
              '300%',
              '400%',
            ])
          ),
          this.rule(),
          this.command('Settings/Scale', () => this.scaleAllMath()),
          this.rule(),
          this.command('Settings/Reset', () => this.resetDefaults()),
        ]),
        this.submenu('Language', this.languageSubmenu()),
        this.rule(),
        this.label('Label/Accessibility'),
        this.submenu('Speech', [
          this.checkbox('Generate', 'speech'),
          this.checkbox('Subtitles', 'subtitles'),
          this.checkbox('AutoVoicing', 'voicing'),
          this.rule(),
          this.label('Label/Rules'),
          this.submenu(
            'Mathspeak',
            this.radioGroup('speechRules', '', [
              'mathspeak-default',
              'mathspeak-brief',
              'mathspeak-sbrief',
            ])
          ),
          this.submenu(
            'Clearspeak',
            this.radioGroup('speechRules', '', ['clearspeak-default'])
          ),
        ]),
        this.submenu('Braille', [
          this.checkbox('Generate', 'braille'),
          this.checkbox('Subtitles', 'viewBraille'),
          this.checkbox('Braille/Speech', 'brailleSpeech', {
            hidden: true,
          }),
          this.checkbox('Braille/Combine', 'brailleCombine'),
          this.rule(),
          this.label('Label/Code'),
          this.radioGroup('brailleCode', 'Braille', ['nemeth', 'ueb', 'euro']),
        ]),
        this.submenu('Explorer', [
          this.submenu('Highlight', [
            this.submenu(
              'Highlight/Background',
              this.radioGroup('backgroundColor', 'Highlight', [
                'Blue',
                'Red',
                'Green',
                'Yellow',
                'Cyan',
                'Magenta',
                'White',
                'Black',
              ])
            ),
            this.slider('backgroundOpacity'),
            this.submenu(
              'Highlight/Foreground',
              this.radioGroup('foregroundColor', 'Highlight', [
                'Black',
                'White',
                'Magenta',
                'Cyan',
                'Yellow',
                'Green',
                'Red',
                'Blue',
              ])
            ),
            this.slider('foregroundOpacity'),
            this.rule(),
            this.radioGroup('highlight', 'Highlight', [
              'None',
              'Hover',
              'Flame',
            ]),
            this.rule(),
            this.checkbox('Highlight/TreeColoring', 'treeColoring'),
          ]),
          this.submenu('Magnification', [
            this.radioGroup('magnification', 'Magnification', [
              'None',
              'Keyboard',
              'Mouse',
            ]),
            this.rule(),
            this.radioGroup('magnify', '.', ['200%', '300%', '400%', '500%']),
          ]),
          this.submenu('Semantic/Info', [
            this.checkbox('Semantic/Type', 'infoType'),
            this.checkbox('Semantic/Role', 'infoRole'),
            this.checkbox('Semantic/Prefix', 'infoPrefix'),
          ]),
          this.rule(),
          this.submenu('RoleDescription', [
            this.radioGroup('roleDescription', Aria.roleDescPrefix, [
              'MathJax expression',
              'MathJax',
              'math',
              'clickable math',
              'explorable math',
              'none',
            ]),
          ]),
          this.checkbox('Tabbing/MathHelp', 'help'),
        ]),
        this.submenu('Options', [
          this.checkbox('Options/Enrich', 'enrich'),
          this.checkbox('Options/Collapsible', 'collapsible'),
          this.checkbox('Options/AutoCollapse', 'autocollapse', {
            disabled: true,
          }),
          this.rule(),
          this.checkbox('Tabbing/InTabOrder', 'inTabOrder'),
          this.submenu('Tabbing/TabSelects', [
            this.radioGroup('tabSelects', 'Tabbing', ['all', 'last']),
          ]),
          this.rule(),
          this.checkbox('Options/AssistiveMml', 'assistiveMml'),
        ]),
        this.rule(),
        this.command('About', () => this.about()),
        this.command('Help', () => this.help()),
      ],
    }) as MJContextMenu;
    const menu = this.menu;
    menu.settings = this.settings;
    menu.findID('Settings', 'Wide/Expressions', 'Elide').disable();
    menu.setJax(this.jax);
    this.checkLoadableItems();
    const cache: [string, string][] = [];
    MJContextMenu.DynamicSubmenus.set('Show/Annotation', [
      AnnotationMenu.showAnnotations(
        () => this.annotationBox(),
        this.options.annotationTypes,
        cache
      ),
      '',
    ]);
    MJContextMenu.DynamicSubmenus.set('Copy/Annotation', [
      AnnotationMenu.copyAnnotations(cache),
      '',
    ]);
    CssStyles.addMenuStyles(this.document.document as Document);
  }

  /**
   * Check whether the startup and loader modules are available, and
   *   if not, disable the a11y modules (since we can't load them
   *   or know if they are available).
   * Otherwise, check if any need to be loaded
   */
  protected checkLoadableItems() {
    if (MathJax && MathJax._ && MathJax.loader && MathJax.startup) {
      const settings = this.settings;
      const options = this.document.options;
      if (
        (settings.enrich ||
          (settings.speech && options.enableSpeech) ||
          (settings.braille && options.enableBraille)) &&
        !MathJax._?.a11y?.explorer
      ) {
        this.loadA11y('explorer');
      }
      if (settings.collapsible && !MathJax._?.a11y?.complexity) {
        this.loadA11y('complexity');
      }
      if (settings.assistiveMml && !MathJax._?.a11y?.['assistive-mml']) {
        this.loadA11y('assistive-mml');
      }
    } else {
      const menu = this.menu;
      for (const name of Object.keys(this.jax)) {
        if (!this.jax[name]) {
          menu.findID('Settings', 'Renderer', name).disable();
        }
      }
      menu.findID('Speech').disable();
      menu.findID('Braille').disable();
      menu.findID('Explorer').disable();
      menu.findID('Options', 'AutoCollapse').disable();
      menu.findID('Options', 'Collapsible').disable();
      menu.findID('Options', 'Enrich').disable();
      menu.findID('Options', 'AssistiveMml').disable();
    }
  }

  /**
   * Enable/disable an assistive submenu's items
   *
   * @param {string} name The name of the item
   * @param {boolean} enable  True to enable, false to disable
   */
  protected enableAccessibilityItems(name: string, enable: boolean) {
    const menu = (this.menu.findID(name) as Submenu).submenu;
    for (const item of menu.items.slice(1)) {
      if (item instanceof Rule) continue;
      enable && (!(item instanceof Submenu) || item.submenu.items.length)
        ? item.enable()
        : item.disable();
    }
  }

  /*======================================================================*/

  /**
   * Look up the saved settings from localStorage and merge them into the menu settings
   */
  protected mergeUserSettings() {
    try {
      const json = localStorage.getItem(Menu.MENU_STORAGE);
      if (!json) return;
      const settings = JSON.parse(json);
      Object.assign(this.settings, settings);
      this.setA11y(settings);
    } catch (err) {
      Locale.warn(COMPONENT, 'Warn/StorageError', err.message);
    }
  }

  /**
   * Save any non-default menu settings in localStorage
   */
  protected saveUserSettings() {
    const settings = {} as { [key: string]: any };
    for (const name of Object.keys(this.settings) as (keyof MenuSettings)[]) {
      if (this.settings[name] !== this.defaultSettings[name]) {
        settings[name] = this.settings[name];
      }
    }
    try {
      if (Object.keys(settings).length) {
        localStorage.setItem(Menu.MENU_STORAGE, JSON.stringify(settings));
      } else {
        localStorage.removeItem(Menu.MENU_STORAGE);
      }
      localStorage.setItem(Menu.LOCALE_STORAGE, this.settings.locale);
    } catch (err) {
      Locale.warn(COMPONENT, 'Warn/StorageError', err.message);
    }
  }

  /**
   * Merge menu settings into the a11y document options.
   *
   * @param {{[key: string]: any}} options The options.
   */
  protected setA11y(options: { [key: string]: any }) {
    if (MathJax._?.a11y?.explorer) {
      MathJax._.a11y.explorer_ts.setA11yOptions(this.document, options);
    }
  }

  /**
   * Get the the value of an a11y option
   *
   * @param {string} option   The name of the ptions to get
   * @returns {any}           The value of the option
   */
  protected getA11y(option: string): any {
    if (MathJax._?.a11y?.explorer) {
      const options = this.document.options as any;
      if (options.a11y[option] !== undefined) {
        return options.a11y[option];
      }
      return options.sre[option];
    }
  }

  /*======================================================================*/

  /**
   * Do what is needed to apply the initial user settings
   */
  protected applySettings() {
    this.setTabOrder(this.settings.inTabOrder);
    const options = this.document.options;
    options.sre.braille = this.settings.brailleCode;
    options.enableAssistiveMml = this.settings.assistiveMml;
    this.enableAccessibilityItems('Speech', this.settings.speech);
    this.enableAccessibilityItems('Braille', this.settings.braille);
    this.setAccessibilityMenus();
    const renderer = (this.settings.renderer.replace(/[^a-zA-Z0-9]/g, '') ||
      'CHTML') as RENDERER;
    (Menu._loadingPromise || Promise.resolve()).then(() => {
      const settings = this.settings;
      this.applyRendererOptions(this.document.outputJax);
      if (!settings.speechRules) {
        const sre = this.document.options.sre;
        settings.speechRules = `${sre.domain || 'clearspeak'}-${sre.style || 'default'}`;
      }
      if (renderer !== this.defaultSettings.renderer) {
        this.document.whenReady(() => this.setRenderer(renderer, false));
      }
    });
  }

  /**
   * @param {string} overflow   The new overflow value
   */
  protected setOverflow(overflow: string) {
    this.document.outputJax.options.displayOverflow = overflow.toLowerCase();
    if (!Menu.loading && this.initialized) {
      this.document.rerenderPromise();
    }
  }

  /**
   * @param {boolean} breaks   The new in-line break value
   */
  protected setInlineBreaks(breaks: boolean) {
    this.document.outputJax.options.linebreaks.inline = breaks;
    if (!Menu.loading && this.initialized) {
      this.document.rerenderPromise();
    }
  }

  /**
   * @param {string} scale   The new scaling value
   */
  protected setScale(scale: number) {
    this.document.outputJax.options.scale = scale;
    if (!Menu.loading && this.initialized) {
      this.document.rerenderPromise();
    }
  }

  /**
   * If the jax is already on record, just use it, otherwise load the new one
   *
   * @param {RENDERER} jax       The name of the jax to switch to
   * @param {boolean} rerender   True if the document should be rerendered
   * @returns {Promise}          A promise that is resolved when the renderer is set
   *                               and rerendering complete
   */
  protected setRenderer(
    jax: RENDERER,
    rerender: boolean = true
  ): Promise<void> {
    if (Object.hasOwn(this.jax, jax) && this.jax[jax]) {
      this.applyRendererOptions(this.jax[jax]);
      return this.setOutputJax(jax, rerender);
    }
    const name = jax.toLowerCase();
    return new Promise<void>((ok, fail) => {
      this.loadComponent('output/' + name, () => {
        const startup = MathJax.startup;
        if (!(name in startup.constructors)) {
          return fail(new Error(localize('Warn/ComponentNotLoaded', name)));
        }
        startup.useOutput(name, true);
        startup.output = this.applyRendererOptions(startup.getOutputJax());
        startup.output.setAdaptor(this.document.adaptor);
        startup.output.initialize();
        this.jax[jax] = startup.output;
        this.setOutputJax(jax, rerender)
          .then(() => ok())
          .catch((err) => fail(err));
      });
    });
  }

  /**
   * @param {OutputJax<HTMLElement, Text, Document>} output   The output jax to adjust.
   * @returns {OutputJax<HTMLElement, Text, Document>}        The adjusted output jax.
   */
  protected applyRendererOptions(
    output: OutputJax<HTMLElement, Text, Document>
  ): OutputJax<HTMLElement, Text, Document> {
    const settings = this.settings;
    const options = output.options;
    options.scale = settings.scale;
    options.displayOverflow = settings.overflow.toLowerCase();
    if (options.linebreaks) {
      options.linebreaks.inline = settings.breakInline;
    }
    return output;
  }

  /**
   * Set up the new jax and link it to the document,
   * load any needed extensions, and then rerender the math, if needed
   *
   * @param {string} jax         The name of the jax to switch to
   * @param {boolean} rerender   True if the document should be rerendered
   * @returns {Promise}          A promise that is resolved when the renderer is set
   *                               and rerendering complete
   */
  protected setOutputJax(jax: string, rerender: boolean = true): Promise<void> {
    this.jax[jax].setAdaptor(this.document.adaptor);
    this.document.outputJax = this.jax[jax];
    const promise = this.loadRequiredExtensions();
    return rerender
      ? promise.then(() => mathjax.handleRetriesFor(() => this.rerender()))
      : promise.then(() => {});
  }

  /**
   * Load the required extensions into the new output jax
   *
   * @returns {Promise} The promise combining all loading promises
   */
  protected loadRequiredExtensions(): Promise<any[]> {
    const jax = this.document.outputJax.name.toLowerCase();
    const paths = [];
    for (const path of this.requiredExtensions) {
      paths.push(`[${path}]/${jax}`);
    }
    this.requiredExtensions = [];
    return MathJax.loader.load(...paths);
  }

  /**
   * Add extensions that need to be loaded when the renderer changes
   *
   * @param {string[]} extensions The list of extensions
   */
  public addRequiredExtensions(extensions: string[]) {
    if (extensions) {
      const set = new Set<string>([...this.requiredExtensions, ...extensions]);
      this.requiredExtensions = [...set];
    }
  }

  /**
   * @param {boolean} tab   True for including math in the tab order, false for not
   */
  protected setTabOrder(tab: boolean) {
    const menu = this.menu.findID('Options', 'Tabbing/TabSelects');
    tab ? menu.enable() : menu.disable();
    this.menu.store.inTaborder(tab);
  }

  /**
   * @param {boolean} mml   True to output hidden Mathml, false to not
   */
  protected setAssistiveMml(mml: boolean) {
    this.document.options.enableAssistiveMml = mml;
    if (mml) {
      this.noRerender(() => {
        if (this.settings.speech) {
          this.menu.pool.lookup('speech').setValue(false);
        }
        if (this.settings.braille) {
          this.menu.pool.lookup('braille').setValue(false);
        }
      });
    }
    if (!mml || MathJax._?.a11y?.['assistive-mml']) {
      this.rerender();
    } else {
      this.loadA11y('assistive-mml');
    }
  }

  /**
   * Enable/disable assistive menus based on enrichment setting
   */
  protected setAccessibilityMenus() {
    const enable = this.settings.enrich;
    const method = enable ? 'enable' : 'disable';
    ['Speech', 'Braille', 'Explorer'].forEach((id) =>
      this.menu.findID(id)[method]()
    );
    const options = this.document.options;
    options.enableSpeech =
      options.enableBraille =
      options.enableExplorer =
        enable;
    if (!enable) {
      this.settings.collapsible = false;
      this.document.options.enableComplexity = false;
    }
  }

  /**
   * @param {boolean} speech   True to enable speech, false to not
   */
  protected setSpeech(speech: boolean) {
    this.enableAccessibilityItems('Speech', speech);
    this.document.options.enableSpeech = speech;
    if (speech) {
      if (this.settings.assistiveMml) {
        this.noRerender(() =>
          this.menu.pool.lookup('assistiveMml').setValue(false)
        );
      }
      if (this.settings.brailleSpeech) {
        this.noRerender(() =>
          this.menu.pool.lookup('brailleSpeech').setValue(false)
        );
      }
    }
    if (!speech || MathJax._?.a11y?.explorer) {
      this.rerender(STATE.COMPILED);
    } else {
      this.loadA11y('explorer');
    }
  }

  /**
   * @param {boolean} braille   True to enable braille, false to not
   */
  protected setBraille(braille: boolean) {
    this.enableAccessibilityItems('Braille', braille);
    this.document.options.enableBraille = braille;
    if (braille && this.settings.assistiveMml) {
      this.noRerender(() =>
        this.menu.pool.lookup('assistiveMml').setValue(false)
      );
    }
    if (!braille || MathJax._?.a11y?.explorer) {
      this.rerender(STATE.COMPILED);
    } else {
      this.loadA11y('explorer');
    }
  }

  /**
   * @param {string} code   The Braille code format (nemeth, ueb, or euro)
   */
  protected setBrailleCode(code: string) {
    const sre = this.document.options.sre;
    sre.braille = code as typeof sre.braille;
    this.rerender(STATE.COMPILED);
  }

  /**
   * @param {boolean} speech   Whether to use aria-label for Braille
   */
  protected setBrailleSpeech(speech: boolean) {
    if (speech && this.settings.speech) {
      this.noRerender(() => this.menu.pool.lookup('speech').setValue(false));
    } else {
      this.enableAccessibilityItems('Speech', true);
    }
    this.settings.brailleCombine =
      this.document.options.a11y.brailleCombine = false;
    this.rerender(STATE.COMPILED);
  }

  /**
   * @param {boolean} _speech   Whether to combine Braille into aria-label
   */
  protected setBrailleCombine(_speech: boolean) {
    if (this.settings.brailleSpeech) {
      this.menu.pool.lookup('brailleSpeech').setValue(false);
    }
    this.settings.brailleSpeech =
      this.document.options.a11y.brailleSpeech = false;
    this.rerender(STATE.COMPILED);
  }

  /**
   * @param {string} locale   The speech locale
   */
  protected setLocale(locale: string) {
    this.document.options.sre.locale = locale;
    Locale.setLocale(locale).then(() => {
      this.initMenu();
      this.rerender(STATE.COMPILED);
    });
  }

  /**
   * Rerender when the role description changes
   */
  protected setRoleDescription() {
    this.rerender(STATE.COMPILED);
  }

  /**
   * @param {boolean} enrich   True to enable enriched math, false to not
   */
  protected setEnrichment(enrich: boolean) {
    this.document.options.enableEnrichment = enrich;
    this.setAccessibilityMenus();
    if (!enrich || MathJax._?.a11y?.explorer) {
      this.rerender(STATE.COMPILED);
    } else {
      this.loadA11y('explorer');
    }
  }

  /**
   * @param {boolean} collapse   True to enable collapsible math, false to not
   */
  protected setCollapsible(collapse: boolean) {
    this.document.options.enableComplexity = collapse;
    if (collapse && !this.settings.enrich) {
      this.settings.enrich = this.document.options.enableEnrichment = true;
      this.setAccessibilityMenus();
    }
    if (!collapse) {
      this.menu.pool.lookup('highlight').setValue('None');
    }
    if (!collapse || MathJax._?.a11y?.complexity) {
      this.rerender(STATE.COMPILED);
    } else {
      this.loadA11y('complexity');
    }
  }

  /**
   * @param {string} value   The value that highlighting should have
   */
  protected setHighlight(value: string) {
    if (value === 'None') return;
    if (!this.settings.collapsible) {
      //
      //  Turn on collapsible math if it isn't already
      //
      const variable = this.menu.pool.lookup('collapsible');
      variable.setValue(true);
      (variable as any).items[0]?.executeCallbacks_?.();
    }
    if (!Menu.loadingPromises.has('a11y/complexity')) {
      this.rerender(STATE.COMPILED);
    }
  }

  /**
   * @param {string} type      'fg' or 'bg'
   * @param {string} name      The color name
   * @param {string} opacity   The color's opacity percentage
   */
  protected setColor(type: string, name: string, opacity?: string) {
    const a11y = this.document.options.a11y;
    if (!name) {
      name = a11y[
        type === 'fg' ? 'foregroundColor' : 'backgroundColor'
      ] as string;
    }
    if (!opacity) {
      opacity = String(
        a11y[type === 'fg' ? 'foregroundOpacity' : 'backgroundOpacity']
      );
    }
    MathJax._.a11y.explorer.Region.LiveRegion.setColor(
      type,
      1,
      name.toLowerCase(),
      parseInt(opacity) / 100
    );
  }

  /**
   * Request the scaling value from the user and save it in the settings
   */
  protected scaleAllMath() {
    const scale = (this.settings.scale * 100).toFixed(1).replace(/.0$/, '');
    const percent = prompt(localize('Scale/Prompt'), scale + '%');
    if (this.current) {
      const speech = (this.menu.mathItem as ExplorerMathItem).explorers.speech;
      speech.refocus = this.current;
      speech.focus();
    }
    if (percent) {
      if (percent.match(/^\s*\d+(\.\d*)?\s*%?\s*$/)) {
        const scale = parseFloat(percent) / 100;
        if (scale) {
          this.menu.pool.lookup('scale').setValue(scale as any);
        } else {
          alert(localize('Scale/NonZero'));
        }
      } else {
        alert(localize('Scale/Percent', '120%'));
      }
    }
  }

  /**
   * Reset all menu settings to the (page) defaults
   */
  protected resetDefaults() {
    this.noRerender(() => {
      const pool = this.menu.pool;
      const settings = this.defaultSettings;
      for (const name of Object.keys(settings) as (keyof MenuSettings)[]) {
        const variable = pool.lookup(name as string);
        if (variable) {
          if (variable.getValue() !== settings[name]) {
            variable.setValue(settings[name] as string | boolean);
            const item = (variable as any).items[0];
            if (item) {
              item.executeCallbacks_();
            }
          }
        } else if (Object.hasOwn(this.settings, name)) {
          (this.settings as any)[name] = settings[name];
        }
      }
    });
    this.rerender(STATE.COMPILED);
  }

  /*======================================================================*/

  /**
   * Check if a component is loading, and restart if it is
   *
   * @param {string} name   The name of the component to check if it is loading
   */
  public checkComponent(name: string) {
    const promise = Menu.loadingPromises.get(name);
    if (promise) {
      mathjax.retryAfter(promise);
    }
  }

  /**
   * Attempt to load a component and perform a callback when done
   *
   * @param {string} name           The name of the component to load
   * @param {() => void} callback   The callback for after loading
   */
  protected loadComponent(name: string, callback: () => void) {
    if (Menu.loadingPromises.has(name)) return;
    const loader = MathJax.loader;
    if (!loader) return;
    Menu.loading++;
    const promise = loader
      .load(name)
      .then(() => {
        Menu.loading--;
        Menu.loadingPromises.delete(name);
        if (Menu.loading === 0 && Menu._loadingPromise) {
          Menu._loadingPromise = null;
          Menu._loadingOK();
        }
        callback();
      })
      .catch((err) => {
        if (Menu._loadingPromise) {
          Menu._loadingPromise = null;
          Menu._loadingFailed(err);
        } else {
          console.warn(err);
        }
      });
    Menu.loadingPromises.set(name, promise);
  }

  /**
   * Attempt to load an a11y component
   *
   * @param {string} component   The name of the a11y component to load
   */
  public loadA11y(component: string) {
    const noEnrich = !STATE.ENRICHED;
    this.loadComponent('a11y/' + component, () => {
      const startup = MathJax.startup;
      //
      // Unregister the handler and get a new one (since the component
      // will have added a handler extension), then register the new one
      //
      mathjax.handlers.unregister(startup.handler);
      startup.handler = startup.getHandler();
      mathjax.handlers.register(startup.handler);
      //
      // Save the old document and get a new one, attaching the
      //   original menu (this), and transfering any math items
      //   from the original document, then rerender with the
      //   updated document (from the new handler)
      //
      const document = this.document;
      this.document = startup.document = startup.getDocument();
      this.document.processed = document.processed;
      this.document.menu = this;
      if (document.webworker) {
        this.document.webworker = document.webworker;
      }
      this.setA11y(this.settings);
      this.defaultSettings = Object.assign(
        {},
        this.document.options.a11y,
        MathJax.config?.options?.a11y || {},
        this.defaultSettings
      );
      this.document.outputJax.reset();
      this.transferMathList(document);
      this.document.processed = document.processed;
      if (!Menu._loadingPromise) {
        this.document.outputJax.reset();
        mathjax.handleRetriesFor(() => {
          this.rerender(
            component === 'complexity' || noEnrich
              ? STATE.COMPILED
              : STATE.TYPESET
          );
        });
      }
    });
  }

  /**
   * @param {MenuMathDocument} document  The original document whose list is to be transferred
   */
  protected transferMathList(document: MenuMathDocument) {
    const MathItem = this.document.options.MathItem; // This has been updated by the new handler
    for (const item of document.math) {
      const math = new MathItem(); // Make a new MathItem
      Object.assign(math, item); // Copy the old data to the new math item
      this.document.math.push(math); // Add it to the current document
    }
  }

  /**
   * @param {HTMLMATHITEM} math   The MathItem to serialize as MathML
   * @returns {string}            The serialized version of the internal MathML
   */
  protected toMML(math: HTMLMATHITEM): string {
    return this.MmlVisitor.visitTree(math.root, math, {
      filterSRE: !this.settings.showSRE,
      filterTex: !this.settings.showTex,
      texHints: this.settings.texHints,
      semantics: this.settings.semantics && math.inputJax.name !== 'MathML',
    });
  }

  /**
   * @param {HTMLMATHITEM} math   The MathItem to serialize as SVG
   * @returns {Promise<string>}   A promise returning the serialized SVG
   */
  protected async toSVG(math: HTMLMATHITEM): Promise<string> {
    const jax = this.jax.SVG;
    if (!jax) {
      return localize('Svg/NotProduced');
    }
    const adaptor = jax.adaptor;
    const cache = jax.options.fontCache;
    const breaks = !!math.root.getProperty('process-breaks');
    if (
      cache !== 'global' &&
      (math.display || !breaks) &&
      adaptor.getAttribute(math.typesetRoot, 'jax') === 'SVG'
    ) {
      for (const child of adaptor.childNodes(math.typesetRoot)) {
        if (adaptor.kind(child) === 'svg') {
          return this.formatSvg(adaptor.serializeXML(child as HTMLElement));
        }
      }
    }
    return this.typesetSVG(math, cache, breaks);
  }

  /**
   * @param {HTMLMATHITEM} math   The MathItem to serialize as SVG
   * @param {string} cache        The SVG font cache type
   * @param {boolean} breaks      True if there are inline breaks
   * @returns {Promise<string>}   A promise returning the serialized SVG
   */
  protected async typesetSVG(
    math: HTMLMATHITEM,
    cache: 'local' | 'global' | 'none',
    breaks: boolean
  ): Promise<string> {
    const jax = this.jax.SVG as SVG<HTMLElement, Text, Document>;
    const div = jax.html('div');
    if (cache === 'global') {
      jax.options.fontCache = 'local';
    }
    const root = math.root;
    math.root = root.copy(true);
    math.root.setInheritedAttributes({}, math.display, 0, false);
    if (breaks) {
      jax.unmarkInlineBreaks(math.root);
      math.root.setProperty('inlineMarked', false);
    }
    await mathjax.handleRetriesFor(() => {
      jax.toDOM(math, div, jax.document);
    });
    math.root = root;
    jax.options.fontCache = cache;
    return this.formatSvg(jax.adaptor.serializeXML(div));
  }

  /**
   * @param {string} svg   The serialzied SVG to adjust
   * @returns {string}     The adjusted SVG string
   */
  protected formatSvg(svg: string): string {
    //
    // Insert the minimal CSS styles
    //
    const css = (this.constructor as typeof Menu).SvgCss;
    svg = svg.match(/^<svg.*?><defs>/)
      ? svg.replace(/<defs>/, `<defs><style>${css}</style>`)
      : svg.replace(/^(<svg.*?>)/, `$1<defs><style>${css}</style></defs>`);
    //
    // Use black as default color
    //
    svg = svg
      .replace(/ (?:role|focusable)=".*?"/g, '')
      .replace(/"currentColor"/g, '"black"');
    //
    // Add newlines and indentation
    //
    const SVG = svg.split(/(<\/?[a-zA-Z].*?>)/);
    for (let i = 2, spaces = ''; i < SVG.length; i += 2) {
      const prev = SVG[i - 1];
      const next = SVG[i + 1];
      if (prev.charAt(1) !== '/' && prev.charAt(prev.length - 2) !== '/') {
        spaces += '  ';
      }
      if (next) {
        if (next.charAt(1) === '/') spaces = spaces.slice(2);
        SVG[i + 1] = next.replace(
          ' xmlns:xlink="http://www.w3.org/1999/xlink"',
          ''
        );
      }
      if (SVG[i]) {
        SVG[i] = '\n  ' + spaces + SVG[i].replace(/\n/g, '\n  ' + spaces);
      }
      SVG[i] += '\n' + spaces;
    }
    svg = SVG.join('');
    //
    // Remove unwanted attributes
    //
    if (!this.settings.showSRE) {
      svg = svg.replace(
        / (?:data-semantic-.*?|data-collapse-.*?|data-speech-node)=".*?"/g,
        ''
      );
    }
    if (!this.settings.showTex) {
      svg = svg.replace(/ data-latex(?:-item)?=".*?"/g, '');
    }
    if (!this.settings.texHints) {
      svg = svg
        .replace(
          / data-mjx-(?:texclass|alternate|variant|pseudoscript|smallmatrix|mathaccent|auto-op|script-align|vbox)=".*?"/g,
          ''
        )
        .replace(/ data-mml-node="TeXAtom"/g, '');
    }
    //
    // Return the result
    //
    return `${XMLDECLARATION}\n${svg}`;
  }

  /*======================================================================*/

  /**
   * @param {MouseEvent|null} event   The event triggering the zoom (or null for from a menu pick)
   * @param {string} type             The type of event occurring (click, dblclick)
   */
  protected zoom(event: MouseEvent, type: string) {
    if (!event || this.isZoomEvent(event, type)) {
      this.zoomBox();
    }
  }

  /**
   * @param {MouseEvent} event   The event triggering the zoom action
   * @param {string} zoom        The type of event (click, dblclick) that occurred
   * @returns {boolean}          True if the event is the right type and has the needed modifiers
   */
  protected isZoomEvent(event: MouseEvent, zoom: string): boolean {
    return (
      this.settings.zoom === zoom &&
      (!this.settings.alt || event.altKey) &&
      (!this.settings.ctrl || event.ctrlKey) &&
      (!this.settings.cmd || event.metaKey) &&
      (!this.settings.shift || event.shiftKey)
    );
  }

  /**
   * Rerender the output if we aren't in the middle of loading a new component
   *   (in which case, we will rerender in the callback performed after it is loaded)
   *
   * @param {number=} start   The state at which to start rerendering
   */
  protected rerender(start: number = STATE.TYPESET) {
    this.rerenderStart = Math.min(start, this.rerenderStart);
    if (!Menu.loading && MathJax.startup.hasTypeset) {
      this.document.whenReady(async () => {
        if (this.rerenderStart <= STATE.COMPILED) {
          this.document.reset({ inputJax: [] });
        }
        await this.document.rerenderPromise(this.rerenderStart);
        this.rerenderStart = STATE.LAST;
      });
    }
  }

  protected noRerender(exec: () => void) {
    Menu.loading++; // pretend we're loading, to suppress rerendering durring exec() call
    try {
      exec();
      Menu.loading--;
    } catch (err) {
      Menu.loading--; // make sure this resets if there is an error
      throw err;
    }
  }

  /**
   * Copy the serialzied MathML to the clipboard
   */
  protected copyMathML() {
    MenuUtil.copyToClipboard(this.toMML(this.menu.mathItem));
  }

  /**
   * Copy the original form to the clipboard
   */
  protected copyOriginal() {
    MenuUtil.copyToClipboard(this.menu.mathItem.math.trim());
  }

  /**
   * Copy the SVG image to the clipboard
   */
  protected copySvgImage() {
    this.toSVG(this.menu.mathItem).then((svg) => {
      MenuUtil.copyToClipboard(svg);
    });
  }

  /**
   * Copy the speech text to the clipboard
   */
  protected copySpeechText() {
    MenuUtil.copyToClipboard(this.menu.mathItem.outputData.speech);
  }

  /**
   * Copy the speech text to the clipboard
   */
  protected copyBrailleText() {
    MenuUtil.copyToClipboard(this.menu.mathItem.outputData.braille);
  }

  /**
   * Copy the error message to the clipboard
   */
  protected copyErrorMessage() {
    MenuUtil.copyToClipboard(this.menu.errorMsg.trim());
  }

  /*======================================================================*/

  /**
   * @param {HTMLMATHITEM} math   The math to attach the context menu and zoom triggers to
   */
  public addMenu(math: HTMLMATHITEM) {
    this.addEvents(math);
    this.menu.store.insert(math.typesetRoot);
    math.typesetRoot.tabIndex = this.settings.inTabOrder ? 0 : -1;
  }

  /**
   * @param {HTMLMATHITEM} math   The math item to which listeners are to be attached
   */
  public addEvents(math: HTMLMATHITEM) {
    const node = math.typesetRoot;
    node.addEventListener(
      'mousedown',
      () => {
        this.menu.mathItem = math;
        this.current = (math as any).explorers?.speech?.current;
      },
      true
    );
    node.addEventListener(
      'contextmenu',
      () => {
        this.menu.mathItem = math;
        const speech = (math as any).explorers?.speech;
        if (speech) {
          math.outputData.nofocus = !this.current;
          speech.refocus = this.current;
        }
      },
      true
    );
    node.addEventListener('keydown', () => (this.menu.mathItem = math), true);
    node.addEventListener('click', (event) => this.zoom(event, 'Click'), true);
    node.addEventListener(
      'dblclick',
      (event) => this.zoom(event, 'DoubleClick'),
      true
    );
  }

  /**
   * Clear the information about stored context menus
   */
  public clear() {
    this.menu.store.clear();
  }

  /*======================================================================*/

  /**
   * Create JSON for a variable controlling a menu setting
   *
   * @param {keyof MenuSettings} name     The setting for which to make a variable
   * @param {(value: T) => void} action   Optional function to perform after setting the value
   * @returns {object}                    The JSON for the variable
   *
   * @template T    The type of variable being defined
   */
  public variable<T extends string | number | boolean>(
    name: keyof MenuSettings,
    action?: (value: T) => void
  ): object {
    return {
      name: name,
      getter: () => this.settings[name],
      setter: (value: T) => {
        (this.settings as any)[name] = value;
        if (action) {
          action(value);
        }
        this.saveUserSettings();
      },
    };
  }

  /**
   * Create JSON for an a11y specific variable.
   *
   * @param {keyof MenuSettings} name   The setting for which to make a variable
   * @param {(value: T) => void} action The action to perform when the variable
   *                                      is updated
   * @returns {object}                  The JSON for the variable
   *
   * @template T    The type of variable being defined
   */
  public a11yVar<T extends string | boolean>(
    name: keyof MenuSettings,
    action?: (value: T) => void
  ): object {
    return {
      name: name,
      getter: () => this.getA11y(name as string),
      setter: (value: T) => {
        (this.settings as any)[name] = value;
        this.setA11y({ [name]: value });
        if (action) {
          action(value);
        }
        this.saveUserSettings();
      },
    };
  }

  /**
   * Create the Languages submenu entries.
   *
   * @returns {object[]}   The submenu definitions
   */
  public languageSubmenu(): object[] {
    return [
      ...(locales as [string, string, boolean][]).map(
        ([locale, name, speechOnly]) => {
          return {
            type: 'radio',
            id: locale,
            content: `${speechOnly ? '\u2022 ' : ''}${name} (${locale})`,
            variable: 'locale',
          };
        }
      ),
      this.rule(),
      this.label('Label/SpeechOnly'),
    ];
  }

  /**
   * Create JSON for a submenu item
   *
   * @param {string} id           The id for the item
   * @param {any[]} entries       The JSON for the entries
   * @param {boolean=} disabled   True if this item is diabled initially
   * @returns {object}            The JSON for the submenu item
   */
  public submenu(
    id: string,
    entries: any[] = [],
    disabled: boolean = false
  ): object {
    let items = [] as Array<object>;
    for (const entry of entries) {
      if (Array.isArray(entry)) {
        items = items.concat(entry);
      } else {
        items.push(entry);
      }
    }
    return {
      type: 'submenu',
      id,
      content: localize(id),
      menu: { items },
      disabled: items.length === 0 || disabled,
    };
  }

  /**
   * Create JSON for a command item
   *
   * @param {string} id           The id for the item
   * @param {() => void} action   The action function for the command
   * @param {object} other        Other values to include in the generated JSON object
   * @returns {object}            The JSON for the command item
   */
  public command(id: string, action: () => void, other: object = {}): object {
    const content = localize(id);
    return Object.assign({ type: 'command', id, content, action }, other);
  }

  /**
   * Create JSON for a checkbox item
   *
   * @param {string} id           The id for the item
   * @param {string} variable     The (pool) variable to attach to this checkbox
   * @param {object} other        Other values to include in the generated JSON object
   * @returns {object}            The JSON for the checkbox item
   */
  public checkbox(id: string, variable: string, other: object = {}): object {
    const content = localize(id);
    return Object.assign({ type: 'checkbox', id, content, variable }, other);
  }

  /**
   * Create JSON for a group of connected radio buttons
   *
   * @param {string} variable   The (pool) variable to attach to each radio button
   * @param {string} prefix     The prefix to use for localization, or '' for no localization
   * @param {string[]} radios   An array of [string] or [string, string], giving the id and content
   *                              for each radio button (if only one string is given it is used for both)
   * @returns {object[]}        An array of JSON objects for radion buttons
   */
  public radioGroup(
    variable: string,
    prefix: string,
    radios: string[]
  ): object[] {
    return radios.map((item) => this.radio(prefix, item, variable));
  }

  /**
   * Create JSON for a radio button item
   *
   * @param {string} prefix     The prefix to use for localization, or '' for no localization
   * @param {string} id         The id for the item
   * @param {string} variable   The (pool) variable to attach to this radio button
   * @param {object} other      Other values to include in the generated JSON object
   * @returns {object}          The JSON for the radio button item
   */
  public radio(
    prefix: string,
    id: string,
    variable: string,
    other: object = {}
  ): object {
    const key = prefix ? `${prefix}/${id}` : id;
    const content =
      prefix === '.'
        ? id
        : prefix === Aria.roleDescPrefix
          ? Aria.localize(key)
          : localize(key);
    return Object.assign({ type: 'radio', id, content, variable }, other);
  }

  /**
   * Create JSON for a label item
   *
   * @param {string} id   The id for the item
   * @returns {object}    The JSON for the label item
   */
  public label(id: string): object {
    const content = localize(id);
    return { type: 'label', id, content };
  }

  /**
   * Create JSON for a menu rule
   *
   * @returns {object}    The JSON for the rule item
   */
  public rule(): object {
    return { type: 'rule' };
  }

  /**
   * Create JSON for a slider
   *
   * @param {string} variable   The (pool) variable to attach to this slider
   * @returns {object}          The JSON for the slider item
   */
  public slider(variable: string): object {
    return { type: 'slider', variable, content: ' ' };
  }

  /*======================================================================*/
}
