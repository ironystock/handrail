# Where the client departs from the spec

Where [`spec/spec.md`](../spec/spec.md) is silent, unclear or unsafe as written, the client does this. Each waits for a
decision on the spec. The client's [README](README.md) has the rest: what is built, its limits, and how to test it.

Reading:

- **§4.3** `:append` spellings of a mark count, and so does the colon when a `metaCharacter` is set.
- **§5.3** An element that isn't rendered still gives its text when it is a label or is named by `aria-labelledby`.
- **§5.4** A heading also counts when its container is reached through `<header>` or `<hgroup>`. A row's own form is not
  treated as a control when its text is read.
- **§5.6** `problem` uses only text that is showing. Options with the mark, or with the `hidden` attribute on them or
  an ancestor such as `<optgroup>`, are left out, and `value` is absent when the chosen option is marked hidden. An option once secret stays so.

Acting:

- **§8.2** A toggle that the page turns back is `refused`.
- **§8** A `value` or `state` on a verb that takes none is `bad-call`. `expect` with `absent` holds for a ref that is
  `gone`.
- **§9.1** New content that arrives as an open `<details>` is linked but not waited for. Any other `toggle` or `close`
  event is waited for at most a second.
- **§9.4** `invalid` is used only when the step tried to submit something, not when a page script happens to validate.
- **§9.6** Once a navigation starts, a new call isn't refused. The document may stay, as it does for a download.
- **§10.1** The words of a mark in a hidden region are shown to the person. The agent gets the client's own sentence.
- **§10.3** A yes for a native form also covers one `form.submit()` of it by the page, at once or later, in place of the
  submit that was judged, but only when the submit button has no name. With a name, `form.submit()` leaves it out, so it
  fails as `changed`.
- **§10.3** A WebSocket message is asked about only when the control or what covers it has the mark. A sender elsewhere
  with a mark of its own is stopped as `needs-person`, also when the step swapped it in, sent a second message from it,
  or had ended before it sent.
- **§10.3** A secret field that isn't sent still hides the values of its name.
- **§10.3** For a native `set`, the client's own sentence includes the value.
- **§10.3** Pressing a form's submit button and submitting the form count as the same step after a decline.
- **§4.6** `after:step` fires for every step, and its `control` is `null` when none was found.

Publishing:

- **§13.1** `publish` resolves `tools` with the page tools only, because the named tools change over time. `tools` on
  `htmx.handrail` lists those of the moment. With `page: false` and `named: false` nothing is registered, yet it still
  counts as published until `unpublish`.
- **§13.1** Like `use`, `publish` rejects with a `TypeError` for an option it doesn't know, `ruleApproval` included,
  and for a `page` or `named` that isn't `true` or `false`. These checks, like the one of `allow`, come before
  the test for `document.modelContext`.
- **§13.1** `publish` resolves after the named tools are registered as well. Whatever throws inside it withdraws
  everything it registered, so the next `publish` can begin.
- **§13.1** A second `publish` rejects with an `InvalidStateError`. A failed registration rejects with an `Error`
  that names the tool and has the browser's error as `cause`.
- **§13.2** A tool whose `execute` is somehow called after `unpublish` refuses, as `refused`.
- **§13.3** When the client itself fails during a call, `execute` resolves with `refused`: `outcome` is `unknown` for
  `handrail_act` and named tools, and `not-done` for the two reads. `handrail_query` with no input is an empty query.

Named tools:

- **§14.1** A tool on an htmx element that an agent can't press, such as one that requests only on `load` or `change`, isn't
  published, with a warning. On a link, the tool follows it, so `follow`'s refusals apply. One behind a modal dialog is
  still defined, and a call fails as `unreachable`.
- **§14.1** `title` is left out when the label is empty, or when the elements of a tool in rows have different labels.
- **§14.1** A warning names the tool and gives a fixed reason, once per element or name. A tool in a secret region
  or of a secret form isn't published, and its warning calls it "a tool". A hidden or unseen tool, one with a hidden
  submitter, or one in `<math>` or SVG gets no warning. Nor does a tool with an htmx request attribute that htmx
  hasn't initialized, as under `hx-ignore`: it isn't published.
- **§14.2** A field the browser doesn't validate, being disabled or read-only, is left out and never stops a tool. So is
  one that `set` refuses, by `aria-disabled` or `aria-readonly`, though the browser still validates it: a call fails as
  `invalid` if it is required and empty.
- **§14.2** A required field that is hidden, secret, inert, not rendered or a file input stops the tool, named or not.
  Only the last three get a warning. A hidden radio button doesn't stop its group while another can be chosen, and
  the group is then required.
- **§14.2** Fields that share a name must all be checkboxes, each with a value of its own, or the tool isn't published,
  with a warning. A radio group is one field, described by its fieldset. `minimum` and `maximum` are given only when
  `min` and `max` are numbers; a range input without them has the browser's 0 and 100.
- **§14.2** `enum` leaves out disabled options and options under a secret mark. A choice with none left is left out,
  and stops the tool, silently, when it is required. A value that several enabled options have is listed once, and a
  call that gives it fails as `invalid`, as `set` does; a disabled option matches a value only when no enabled one does.
- **§14.2** The input is checked for unknown keys, types, `enum` and `required`, as own properties, so a field may be called
  `__proto__`. `maxLength`, `minimum` and `maximum` are left to `set`, which fails as `invalid` (§8.2). A failure is
  `bad-call`, resolved as `{ ok: false, error }`.
- **§14.2** The result is an `act` result. Its steps are a `set` for each field given (one for each checkbox of a group,
  ticked when its value is listed), then the `submit` or `press`.
- **§14.2** A tool is worked out again when it is called. Through `call`, a tool that is no longer on the page, or is now
  hidden, gives the same `bad-call` as a name that never was. Through WebMCP, a registered tool whose element has left
  gives `gone`.
- **§14.3** A `row` that matches no element of the tool is `not-found`, and one that matches several is `ambiguous`.
  The hints of a tool in rows are joined: `readOnlyHint` only if each element's is, `consequentialHint` if any is.
- **§14.4** The tools are worked out again in a task after `htmx:after:process` or `htmx:finally:swap`, so the swaps of
  one response usually give one look; a response with swap delays can give two, and the second registers nothing that
  hasn't changed. A tool the browser refuses, such as one whose name another script has taken, is tried again at the
  next look, and warned about once.
- **§14.5** The hints come from every request that using the tool can make, as the client predicts it: the submitter's,
  each owner's after its boost and `hx-config`, ancestors' and `from:` listeners', and the browser's own even where htmx
  stops it. `readOnlyHint` needs at least one, all `GET`, and no code, WebSocket message or confirm.
