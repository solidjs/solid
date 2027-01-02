import {
  BOOLEAN_PROP,
  COMPONENT_NODE,
  ChildNode,
  ComponentNode,
  ELEMENT_NODE,
  EXPRESSION_NODE,
  EXPRESSION_PROP,
  ElementNode,
  ROOT_NODE,
  RootNode,
  SPREAD_PROP,
  STATIC_PROP,
  TEXT_NODE,
  parse
} from "./parse.js";
import { tokenize } from "./tokenize.js";
import {
  DOMWithState,
  insert,
  spread,
  createComponent,
  mergeProps,
  claimElement,
  SVGElements,
  MathMLElements,
  Namespaces,
  VoidElements,
  RawTextElements,
  trustedHTML,
  type JSX
} from "@solidjs/web";
import { ComponentRegistry, TaggedJSXInstance } from "./types.js";

const flat = (arr: any[]) => {
  return arr.length === 1 ? arr[0] : arr;
};

function createHtml() {
  const cache = new WeakMap<TemplateStringsArray, RootNode>();
  const rawTextElements = new Set(RawTextElements);
  rawTextElements.delete("template");

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MATHML_NS = "http://www.w3.org/1998/Math/MathML";
  // `ns` is the namespace a static parent puts its children in, as the HTML
  // parser does: inside <svg> or <math>, `title`/`a`/`style` stay foreign.
  // Without one, the tag name alone decides.
  const createElement = (name: string, ns?: string) => {
    ns =
      name === "svg"
        ? SVG_NS
        : name === "math"
          ? MATHML_NS
          : ns || (SVGElements.has(name) ? SVG_NS : MathMLElements.has(name) ? MATHML_NS : ns);
    return ns ? document.createElementNS(ns, name) : document.createElement(name);
  };

  // The HTML parser puts `xlink:` and `xml:` attributes of SVG and MathML
  // elements in their namespaces; without one `xlink:href` is inert.
  const setStaticAttribute = (elem: Element, name: string, value: string) => {
    const foreign = elem.namespaceURI === SVG_NS || elem.namespaceURI === MATHML_NS;
    const prefix = foreign && /^(xlink|xml):/.exec(name)?.[1];
    if (prefix) elem.setAttributeNS(Namespaces[prefix], name, value);
    else elem.setAttribute(name, value);
  };

  // Internal: build a tagged JSX tag bound to a component registry.
  const createTaggedJSX = <T extends ComponentRegistry>(components: T): TaggedJSXInstance<T> => {
    const tag = (strings: TemplateStringsArray, ...values: any[]) => {
      const root = getCachedRoot(strings);

      return renderChildren(root, values, components);
    };
    tag.components = components;
    tag.jsx = tag;
    tag.define = <TNew extends ComponentRegistry>(newComponents: TNew) => {
      return createTaggedJSX({ ...components, ...newComponents });
    };

    return tag as TaggedJSXInstance<T>;
  };

  const getCachedRoot = (strings: TemplateStringsArray): RootNode => {
    let root = cache.get(strings);
    if (!root) {
      root = parse(tokenize(strings, rawTextElements), VoidElements);
      buildTemplate(root, false);
      cache.set(strings, root);
    }
    return root;
  };

  // Build template elements with the same shape as the parsed tree so both can be walked in sync.
  const buildTemplate = (node: RootNode | ChildNode, insideTemplate: boolean): void => {
    if (node.type === ELEMENT_NODE) {
      if (!insideTemplate) {
        const template = document.createElement("template");
        template.content.appendChild(buildNodes(node));
        node.template = template;
        insideTemplate = true;
      }
      node.children.forEach(child => buildTemplate(child, insideTemplate));
    } else if (node.type === COMPONENT_NODE || node.type === ROOT_NODE) {
      if (node.type === COMPONENT_NODE) decodeStaticProps(node);
      node.children.forEach(child => buildTemplate(child, false));
    } else if (node.type === TEXT_NODE && !insideTemplate) {
      textTemplate.innerHTML = trustedHTML(node.value);
      node.value = textTemplate.content.textContent ?? "";
    }
  };

  const textTemplate = document.createElement("template");

  // Decode character references in static attribute strings with the HTML
  // parser's quoted-attribute rules, as plain HTML would: `&amp;` decodes,
  // `&region=` in a URL does not.
  const decodeStaticProps = (node: ElementNode | ComponentNode): void => {
    for (const prop of node.props) {
      if (prop.type !== STATIC_PROP || !prop.value.includes("&")) continue;
      textTemplate.innerHTML = trustedHTML(`<i a="${prop.value.replace(/"/g, "&quot;")}"></i>`);
      prop.value = (textTemplate.content.firstChild as Element).getAttribute("a")!;
    }
  };

  const buildNodes = (
    node: ChildNode,
    ns?: string,
    rawText = false,
    stripFirstLF = false
  ): Node => {
    switch (node.type) {
      case TEXT_NODE:
        if (rawText) return document.createTextNode(node.value);
        textTemplate.innerHTML = trustedHTML(
          (stripFirstLF && node.value.startsWith("\n") ? node.value.slice(1) : node.value).replace(
            /</g,
            "&lt;"
          )
        );
        return document.createTextNode(textTemplate.content.textContent ?? "");
      case EXPRESSION_NODE:
        return document.createComment("+");
      case COMPONENT_NODE:
        return document.createComment(node.name as string);
      case ELEMENT_NODE:
        let hasSpread = false;

        const elem = createElement(node.name, ns);
        // Element-claim contract (`a[href]`, `form[action]`): stamped here,
        // while static props are still visible — the filter below bakes them
        // into the template, after which the runtime can't tell a claim
        // target from any other element. Only the baked case needs a
        // clone-time claim; props that survive into runtime assignment are
        // claimed by `setAttribute`'s own recheck.
        const claimAttr = node.name === "a" ? "href" : node.name === "form" ? "action" : undefined;
        decodeStaticProps(node);
        const spreads = node.props.some(p => p.type === SPREAD_PROP);
        const state = DOMWithState[elem.nodeName];
        const hasDefaultValue =
          state?.defaultValue &&
          node.props.some(p => p.type !== SPREAD_PROP && p.name === "defaultValue");
        // Props located after spread need to be applied after spread for possible overrides.
        node.props = node.props.filter(prop => {
          if (prop.type === STATIC_PROP || prop.type === BOOLEAN_PROP) {
            // As in the compilers, a form default is written as the attribute it
            // stands for, and a `value` beside it is a property. Next to a spread
            // both stay props, for the two to merge.
            const isDefault = state?.[prop.name] === 2;
            if (isDefault || (prop.name === "value" && hasDefaultValue)) {
              if (spreads) return true;
              prop.name = isDefault ? prop.name.slice(7).toLowerCase() : "prop:value";
            }
          }
          if (prop.type === STATIC_PROP) {
            // <select> and <textarea> have no `value` attribute. As in the
            // compilers, a textarea's value is its text and a select's is a
            // property. An unchanged `prop:` isn't written again, so an update to
            // another attribute keeps the user's choice. Next to a spread it stays
            // a prop, for the two to merge.
            if (prop.name === "value" && (node.name === "select" || node.name === "textarea")) {
              if (spreads) return true;
              if (node.name === "textarea") {
                elem.textContent = prop.value;
                node.children = [];
                return false;
              }
              prop.name = "prop:value";
            }
            if (prop.name.startsWith("prop:") || prop.name === "children") return true;
            setStaticAttribute(elem, prop.name, prop.value);
            if (!hasSpread && prop.name === claimAttr) node.claim = true;
            return hasSpread;
          } else if (prop.type === BOOLEAN_PROP) {
            if (prop.name.startsWith("prop:") || prop.name === "children") return true;
            setStaticAttribute(elem, prop.name, "");
            if (!hasSpread && prop.name === claimAttr) node.claim = true;
            return hasSpread;
          } else if (prop.type === SPREAD_PROP) {
            hasSpread = true;
            return hasSpread;
          }
          return true;
        });
        const childRoot = node.name === "template" ? (elem as HTMLTemplateElement).content : elem;
        // An HTML parent, or <foreignObject>, hands its children back to HTML.
        const childNs =
          elem.namespaceURI === SVG_NS
            ? node.name === "foreignObject"
              ? undefined
              : SVG_NS
            : elem.namespaceURI === MATHML_NS
              ? MATHML_NS
              : undefined;
        const childRawText =
          elem.namespaceURI !== SVG_NS &&
          elem.namespaceURI !== MATHML_NS &&
          (node.name === "script" || node.name === "style");
        const stripChildLF =
          childNs === undefined && (node.name === "pre" || node.name === "textarea");
        childRoot.append(
          ...node.children.map((child, index) =>
            buildNodes(child, childNs, childRawText, stripChildLF && index === 0)
          )
        );

        return elem;
    }
  };

  const renderNode = (node: ChildNode, values: any[], components: ComponentRegistry): any => {
    switch (node.type) {
      case TEXT_NODE:
        return node.value;
      case EXPRESSION_NODE:
        return values[node.value];
      case COMPONENT_NODE:
        const component = typeof node.name === "string" ? components[node.name] : values[node.name];
        if (component && typeof component === "function") {
          return createComponent(component, gatherProps(node, values, components));
        } else {
          throw new Error(`Component "${node.name}" not found in registry`);
        }
      case ELEMENT_NODE:
        const element = renderChildren(node, values, components) as Element;
        const props = gatherProps(node, values, components);

        spread(element, props, node.children.length > 0);
        // Static href/action was baked into the template at build, so the
        // spread above never touched it — claim the clone directly.
        if (node.claim) claimElement(element);

        return element;
    }
  };

  const renderChildren = (
    node: RootNode | ComponentNode | ElementNode,
    values: any[],
    components: ComponentRegistry
  ): JSX.Element => {
    if (node.type !== ELEMENT_NODE || !node.template) {
      return flat(node.children.map(n => renderNode(n, values, components)));
    }

    const element = node.template.content.firstChild!.cloneNode(true) as Element;
    const walker = document.createTreeWalker(element, 129);

    const walkNodes = (nodes: ChildNode[], walker: TreeWalker) => {
      const parent = walker.currentNode;
      for (const node of nodes) {
        if (
          node.type === ELEMENT_NODE ||
          node.type === EXPRESSION_NODE ||
          node.type === COMPONENT_NODE
        ) {
          const domNode = (
            walker.currentNode === parent ? walker.firstChild() : walker.nextSibling()
          )!;
          if (node.type === EXPRESSION_NODE || node.type === COMPONENT_NODE) {
            insert(domNode.parentNode!, renderNode(node, values, components), domNode);
          } else {
            if (node.props.length) {
              const props = gatherProps(node, values, components);
              spread(domNode as Element, props, node.children.length > 0);
            }
            if (node.claim) claimElement(domNode as Element);
            walkNodes(
              node.children,
              node.name === "template"
                ? document.createTreeWalker((domNode as HTMLTemplateElement).content, 129)
                : walker
            );
          }
          walker.currentNode = domNode;
        }
      }
    };
    walkNodes(
      node.children,
      node.name === "template"
        ? document.createTreeWalker((element as HTMLTemplateElement).content, 129)
        : walker
    );
    return element;
  };

  const gatherProps = (
    node: ElementNode | ComponentNode,
    values: any[],
    components: ComponentRegistry,
    props: Record<string, any> = {}
  ) => {
    // A merge() result is a read-only view — writes to it are no-ops — so
    // own props are collected into plain objects and the spreads interleaved
    // as sources, merged once at the end in source order (later wins).
    const sources: unknown[] = [];
    let own: Record<string, any> = props;
    for (const prop of node.props) {
      if (
        node.type === COMPONENT_NODE &&
        node.children.length &&
        prop.type !== SPREAD_PROP &&
        prop.name === "children"
      )
        continue;
      switch (prop.type) {
        case BOOLEAN_PROP:
          own[prop.name] = true;
          break;
        case STATIC_PROP:
          own[prop.name] = prop.value;
          break;
        case EXPRESSION_PROP:
          applyGetter(own, prop.name, values[prop.value], node.type === COMPONENT_NODE);
          break;
        case SPREAD_PROP:
          const spreadValue = values[prop.value];
          if (spreadValue && typeof spreadValue !== "object")
            throw new Error("Can only spread objects");
          sources.push(own, spreadValue);
          own = {};
          break;
      }
    }

    // children - childNodes overwrites any props.children
    if (node.type === COMPONENT_NODE && node.children.length) {
      Object.defineProperty(own, "children", {
        get() {
          return renderChildren(node, values, components);
        },
        enumerable: true
      });
    }
    if (sources.length === 0) return own;
    sources.push(own);
    return mergeProps(...sources) as Record<string, any>;
  };

  // Components: every zero-argument function is a getter, so a handler must
  // declare its event argument. Elements: `ref` and `onXxx` handlers are
  // exempt; a lowercase `onclick` is an attribute like any other.
  const applyGetter = (
    props: Record<string, any>,
    name: string,
    value: any,
    component: boolean
  ) => {
    if (
      typeof value === "function" &&
      value.length === 0 &&
      (component || (name !== "ref" && !/^on[A-Z]/.test(name)))
    ) {
      Object.defineProperty(props, name, {
        get() {
          return value();
        },
        enumerable: true
      });
    } else {
      props[name] = value;
    }
  };

  return createTaggedJSX({});
}

const html = createHtml();
export default html;
export type { TaggedJSXInstance, ComponentRegistry, FunctionComponent } from "./types.js";
