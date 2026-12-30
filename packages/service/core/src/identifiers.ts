import { defineStringEnum, IntegrationType, type EnumValue } from "@contfu/core";

/**
 * Property/collection identifier naming conventions supported across integrations.
 */
export const IdentifierFormat = defineStringEnum({
  CamelCase: "camelCase",
  PascalCase: "PascalCase",
  SnakeCase: "snake_case",
  KebabCase: "kebab-case",
  TitleCase: "titleCase",
});

export type IdentifierFormat = EnumValue<typeof IdentifierFormat>;

export interface IntegrationIdentifierRules {
  /** Formats allowed for properties/collections targeting this integration. */
  eligible: readonly IdentifierFormat[];
  /** Default format used when neither the integration nor collection overrides it. */
  defaultFormat: IdentifierFormat;
}

const APP_RULES: IntegrationIdentifierRules = {
  eligible: [IdentifierFormat.CamelCase, IdentifierFormat.PascalCase, IdentifierFormat.SnakeCase],
  defaultFormat: IdentifierFormat.CamelCase,
};

const ALL_FORMATS: readonly IdentifierFormat[] = [
  IdentifierFormat.TitleCase,
  IdentifierFormat.CamelCase,
  IdentifierFormat.PascalCase,
  IdentifierFormat.SnakeCase,
  IdentifierFormat.KebabCase,
];

const INTEGRATION_IDENTIFIER_RULES: Record<IntegrationType, IntegrationIdentifierRules> = {
  [IntegrationType.APP]: APP_RULES,
  [IntegrationType.WEB]: {
    eligible: [IdentifierFormat.CamelCase, IdentifierFormat.SnakeCase, IdentifierFormat.PascalCase],
    defaultFormat: IdentifierFormat.CamelCase,
  },
  [IntegrationType.WEBHOOK]: {
    eligible: [
      IdentifierFormat.CamelCase,
      IdentifierFormat.SnakeCase,
      IdentifierFormat.PascalCase,
      IdentifierFormat.KebabCase,
    ],
    defaultFormat: IdentifierFormat.CamelCase,
  },
  [IntegrationType.NOTION]: {
    eligible: ALL_FORMATS,
    defaultFormat: IdentifierFormat.TitleCase,
  },
  [IntegrationType.STRAPI]: {
    eligible: [IdentifierFormat.SnakeCase, IdentifierFormat.CamelCase],
    defaultFormat: IdentifierFormat.SnakeCase,
  },
  [IntegrationType.CONTENTFUL]: {
    eligible: [IdentifierFormat.CamelCase, IdentifierFormat.SnakeCase],
    defaultFormat: IdentifierFormat.CamelCase,
  },
  [IntegrationType.WORDPRESS]: {
    eligible: [IdentifierFormat.SnakeCase, IdentifierFormat.CamelCase, IdentifierFormat.KebabCase],
    defaultFormat: IdentifierFormat.SnakeCase,
  },
  [IntegrationType.SANITY]: {
    eligible: [IdentifierFormat.CamelCase, IdentifierFormat.SnakeCase],
    defaultFormat: IdentifierFormat.CamelCase,
  },
  [IntegrationType.STORYBLOK]: {
    eligible: [IdentifierFormat.SnakeCase, IdentifierFormat.CamelCase],
    defaultFormat: IdentifierFormat.SnakeCase,
  },
  [IntegrationType.DIRECTUS]: {
    eligible: [IdentifierFormat.SnakeCase, IdentifierFormat.CamelCase],
    defaultFormat: IdentifierFormat.SnakeCase,
  },
  [IntegrationType.PRISMIC]: {
    eligible: [IdentifierFormat.SnakeCase, IdentifierFormat.CamelCase, IdentifierFormat.KebabCase],
    defaultFormat: IdentifierFormat.SnakeCase,
  },
  [IntegrationType.GITHUB]: {
    eligible: [
      IdentifierFormat.CamelCase,
      IdentifierFormat.SnakeCase,
      IdentifierFormat.KebabCase,
      IdentifierFormat.PascalCase,
    ],
    defaultFormat: IdentifierFormat.CamelCase,
  },
};

export function getIntegrationIdentifierRules(
  type: IntegrationType | null | undefined,
): IntegrationIdentifierRules {
  if (type == null) return APP_RULES;
  return INTEGRATION_IDENTIFIER_RULES[type] ?? APP_RULES;
}

export function isIdentifierFormat(value: unknown): value is IdentifierFormat {
  return (
    typeof value === "string" &&
    (Object.values(IdentifierFormat) as readonly string[]).includes(value)
  );
}

export function isEligibleIdentifierFormat(
  type: IntegrationType | null | undefined,
  format: IdentifierFormat,
): boolean {
  return getIntegrationIdentifierRules(type).eligible.includes(format);
}

/**
 * Resolve the effective identifier format:
 * collection override → integration default → integration-type built-in default.
 * Falls back to the integration-type default if an override is not eligible.
 */
export function resolveIdentifierFormat(options: {
  integrationType?: IntegrationType | null;
  integrationFormat?: IdentifierFormat | null;
  collectionFormat?: IdentifierFormat | null;
}): IdentifierFormat {
  const rules = getIntegrationIdentifierRules(options.integrationType);
  if (options.collectionFormat && rules.eligible.includes(options.collectionFormat)) {
    return options.collectionFormat;
  }
  if (options.integrationFormat && rules.eligible.includes(options.integrationFormat)) {
    return options.integrationFormat;
  }
  return rules.defaultFormat;
}

const ASCII_TRANSLITERATIONS: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  ß: "ss",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  æ: "ae",
  ø: "o",
  å: "a",
  Æ: "Ae",
  Ø: "O",
  Å: "A",
};

function stripDiacritics(value: string): string {
  let out = "";
  for (const ch of value) {
    out += ASCII_TRANSLITERATIONS[ch] ?? ch;
  }
  return out.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Split an arbitrary field/collection name into words across spaces, underscores,
 * hyphens, and camelCase/PascalCase boundaries.
 */
export function splitIdentifierWords(input: string, preserveUnicode = false): string[] {
  const cleaned = preserveUnicode ? input.trim() : stripDiacritics(input.trim());
  if (!cleaned) return [];

  // Insert boundary between lower/digit and upper, and between acronym and Upper+lower
  const withBoundaries = cleaned
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");

  const tokenRegex = preserveUnicode ? /[\p{L}\p{N}]+/gu : /[A-Za-z0-9]+/g;
  return withBoundaries.match(tokenRegex) ?? [];
}

function capitalize(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Format an arbitrary label or identifier into the requested IdentifierFormat.
 * Ensures code-safe formats (`camelCase`, `PascalCase`, `snake_case`) never start
 * with a digit.
 */
export function formatIdentifier(input: string, format: IdentifierFormat): string {
  if (input.startsWith("$")) return input;

  const isTitle = format === IdentifierFormat.TitleCase;
  const words = splitIdentifierWords(input, isTitle);
  if (words.length === 0) return isTitle ? "Field" : "field";

  let formatted: string;
  switch (format) {
    case IdentifierFormat.TitleCase:
      return words.map(capitalize).join(" ");
    case IdentifierFormat.CamelCase:
      formatted = words.map((w, i) => (i === 0 ? w.toLowerCase() : capitalize(w))).join("");
      break;
    case IdentifierFormat.PascalCase:
      formatted = words.map(capitalize).join("");
      break;
    case IdentifierFormat.SnakeCase:
      formatted = words.map((w) => w.toLowerCase()).join("_");
      break;
    case IdentifierFormat.KebabCase:
      formatted = words.map((w) => w.toLowerCase()).join("-");
      break;
  }

  if (format !== IdentifierFormat.KebabCase && /^[0-9]/.test(formatted)) {
    return format === IdentifierFormat.PascalCase
      ? `Field${formatted}`
      : format === IdentifierFormat.SnakeCase
        ? `field_${formatted}`
        : `field${formatted}`;
  }

  return formatted;
}
