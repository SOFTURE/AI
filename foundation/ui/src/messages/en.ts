export const en = {
  themeSwitch: {
    legend: "Theme",
    light: "Light",
    dark: "Dark",
    system: "System",
  },
  card: {
    /** Name of the "?" next to a card title. */
    hintLabel: "About: {title}",
    /** Name of the toggle of a collapsible card. */
    expand: "Expand: {title}",
    collapse: "Collapse: {title}",
  },
  field: {
    /** Name of the "?" next to a field label. */
    hintLabel: "Hint: {label}",
  },
  modal: {
    close: "Close",
    cancel: "Cancel",
  },
  actionForm: {
    pending: "Saving…",
    failed: "Could not reach the server. Try again.",
  },
  confirmAction: {
    failed: "Could not reach the server. Try again.",
  },
  copyButton: {
    copy: "Copy",
    copied: "Copied",
    failed: "Copy failed",
    /** Name of the read-only field shown when the clipboard is out of reach. */
    manualLabel: "Text to copy",
    manualHint: "Press Ctrl+C (Cmd+C on a Mac) to copy.",
  },
  miniProgress: {
    /** Name of a `MiniProgress` drawn without `aria-label` or `aria-labelledby`. */
    label: "Progress",
  },
  externalLink: {
    /** Read by screen readers after the link text. */
    newTab: "(opens in a new tab)",
  },
  appShell: {
    /** Name of the account menu's trigger. */
    accountMenu: "Account",
    /** Name of the phone navigation's trigger and of its navigation. */
    mobileMenu: "Menu",
  },
  stepper: {
    progress: "Step {current} of {total}",
    /** Read by screen readers after a completed step's name. */
    completed: "(completed)",
  },
  checklist: {
    progress: "{done} of {total} done",
    /** Read by screen readers after an item's name. */
    done: "(done)",
    todo: "(to do)",
  },
  colorField: {
    /** Name of the colour picker next to the hex field. */
    picker: "Pick a colour: {label}",
    /** Name of the row of preset swatches above the hex field. */
    presets: "Preset colours: {label}",
  },
  suggestedAmount: {
    /** The chip that fills the suggested amount. */
    use: "Use {amount}",
    /** The inline row's text before its button. */
    suggested: "Suggested: {amount}",
    /** The inline row's text button; the button is still named by `use`. */
    useShort: "use",
    /** Shown instead of the action when there is nothing to suggest. */
    none: "No suggestion",
    /** Name of the "?" that explains the suggestion. */
    hintLabel: "Where the suggestion comes from: {label}",
    /** Name of the "?" that explains why there is no suggestion. */
    noneHintLabel: "Why there is no suggestion: {label}",
  },
  chat: {
    /** Name of the message log. */
    logLabel: "Conversation",
    /** The author line of a message, per role. */
    roles: {
      user: "You",
      assistant: "Assistant",
      system: "System",
    },
    /** Read by screen readers while an answer has no text yet. */
    typing: "Writing…",
    composer: {
      label: "Message",
      placeholder: "Write a message…",
      send: "Send",
      stop: "Stop",
      retry: "Try again",
    },
    /** A tool call's state. */
    tool: {
      pending: "Running…",
      done: "Done",
      error: "Failed",
    },
    reasoning: {
      title: "Reasoning",
      streaming: "Thinking…",
    },
    empty: {
      title: "Start a conversation",
      /** Name of the list of prompt suggestions. */
      suggestions: "Suggestions",
    },
    error: {
      message: "Something went wrong. Try again.",
      retry: "Try again",
    },
  },
  errors: {
    amount_invalid: "Enter an amount with at most two decimal places, for example {example}.",
    amount_out_of_range: "This amount is too large.",
  },
};
