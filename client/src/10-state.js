// 10-state: what every fragment shares. Nothing here touches the page.

const SPEC = 1;
const VERSION = '__VERSION__'; // written by build.mjs from package.json

/** htmx's internal API, handed over when htmx accepts the registration (99-register.js). */
let api = null;

/** What becomes `htmx.handrail`. A fragment adds a member only once it is built. */
const members = {};

/** What use() was given (§4.5). The read side only stores it; nothing here is enforced until act exists. */
const settings = { allow: null, confirm: null, ruleApproval: false };

/**
 * Hooks the act side fills in. While one is null, the member it feeds is left out of results:
 * - busy(control): true while the control's request queue is occupied (§5.6, §9.2)
 * - waitingFor(): the confirm sentence a person is being asked, or null (§7.1)
 */
const later = { busy: null, waitingFor: null };

const startups = [];
/** Run fn once htmx has accepted the registration, and never if it refused. */
function onStart(fn) {
  startups.push(fn);
}

const hookLists = new Map();
/**
 * Add an htmx extension hook, such as 'htmx_config_request'. Several fragments may add the same one.
 * 99-register.js catches what each throws (§4.2); any of them returning false makes the hook return false.
 */
function onHook(name, fn) {
  if (!hookLists.has(name)) hookLists.set(name, []);
  hookLists.get(name).push(fn);
}

const DEFAULTS = { timeout: 30000, confirmTimeout: 300000, limit: 100 };
/** A number from htmx.config.handrail, or its default (§4.4). */
function configured(key) {
  const value = window.htmx.config.handrail?.[key];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEFAULTS[key];
}

/** Give obj a property that is worked out on first use and then kept. */
function lazy(obj, name, make) {
  Object.defineProperty(obj, name, {
    configurable: true,
    enumerable: true,
    get() {
      const value = make(obj);
      Object.defineProperty(obj, name, { value, enumerable: true });
      return value;
    }
  });
}
