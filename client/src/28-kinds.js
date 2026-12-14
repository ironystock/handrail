// 28-kinds: what is a control, its kind and its verbs (§5.1).

const ROLES = ['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'checkbox', 'radio',
  'switch', 'option'];

const VERBS = {
  link: ['follow'], button: ['press'], text: ['set'], file: [], toggle: ['set'], choice: ['set'],
  details: ['open', 'close'], dialog: ['close'], form: ['submit'], action: ['press']
};

const verbsOf = kind => VERBS[kind] ?? ['press']; // role-*

/** Everything that might be a control. kindOf decides. */
function candidateSelector() {
  return `a[href],button,input,textarea,select,details,dialog[open],form,[role],${requestSelector()}`;
}

/** The kind of el, or null if it isn't a control. Visibility and marks are not looked at here. */
function kindOf(el) {
  // An SVG element has no click(), so no verb could work on it.
  if (!(el instanceof HTMLElement)) return null;
  switch (domOf(el).localName) {
    case 'a':
      if (el.hasAttribute('href')) return 'link';
      break;
    case 'button': return 'button';
    case 'textarea': return 'text';
    case 'select': return 'choice';
    case 'details': return 'details';
    case 'form': return 'form';
    case 'dialog':
      if (el.open) return 'dialog';
      break;
    case 'input': return inputKind(el.type);
  }
  if (listensFor(el, isClick) && el.matches(requestSelector())) return 'action';
  const role = (el.getAttribute('role') ?? '').toLowerCase().split(/\s+/)[0];
  return ROLES.includes(role) ? `role-${role}` : null;
}

/** A field, as opposed to a button. A mark on its form doesn't cover its own requests. */
const isField = el => domOf(el).matches(FIELDS) && !(el.localName === 'input' && inputKind(el.type) === 'button');

function inputKind(type) {
  switch (type) {
    case 'hidden': return null;
    case 'submit': case 'button': case 'reset': case 'image': return 'button';
    case 'file': return 'file';
    case 'checkbox': return 'toggle';
    case 'radio': return 'choice';
    default: return 'text';
  }
}

const isRadio = el => el.localName === 'input' && el.type === 'radio';

/** A button that submits a form: the default <button>, type="submit" or type="image". */
function isSubmitButton(el) {
  return (el.localName === 'button' && el.type === 'submit')
    || (el.localName === 'input' && (el.type === 'submit' || el.type === 'image'));
}
