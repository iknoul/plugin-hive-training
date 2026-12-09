import { validationError } from "../errors/app.errors.js";

// Default patterns to block (e.g., HTML/Script tags, prototype pollution keys)
const DEFAULT_BLOCKED_PATTERNS = [
  /<script\b[^>]*>([\s\S]*?)<\/script>/im,
  /<[^>]+>/, // Basic HTML tag check
  /(\$where|\$ne|\$gt|\$lt|\$regex)/i // Common NoSQL injection operators
];

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Validates and scans a request body recursively.
 *
 * @param {Object} req - Express/Node request object (expects req.body)
 * @param {Object} options - Configuration for validation
 * @param {Object} [options.schema] - Expected types for top-level fields, e.g. { age: "number", tags: "array", name: "string" }
 * @param {string[]} [options.required] - List of required top-level field names
 * @param {string[]} [options.exemptFields] - Field names to skip regex scanning (e.g. ["password", "token", "htmlContent"])
 * @param {RegExp[]} [options.blockedPatterns] - Custom array of disallowed regex patterns
 */
export function validateReqBody(req, options = {}) {
    const {
        schema = {},
        required = [],
        exemptFields = ["password", "token", "secret"],
        blockedPatterns = DEFAULT_BLOCKED_PATTERNS,
    } = options;

    const body = req?.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw validationError("Request body must be a valid JSON object");
    }

    // 1. Check required fields
    for (const field of required) {
        if (body[field] === undefined || body[field] === null || body[field] === "") {
        throw validationError(`${field} is required`);
        }
    }

    // 2. Validate specified field types
    for (const [field, expectedType] of Object.entries(schema)) {
        const val = body[field];
        if (val === undefined || val === null) continue; // Skip if optional and not provided

        if (expectedType === "array") {
        if (!Array.isArray(val)) {
            throw validationError(`${field} must be an array`);
        }
        } else if (expectedType === "number") {
        if (typeof val !== "number" || Number.isNaN(val)) {
            throw validationError(`${field} must be a valid number`);
        }
        } else if (expectedType === "string") {
        if (typeof val !== "string") {
            throw validationError(`${field} must be a string`);
        }
        } else if (expectedType === "object") {
        if (typeof val !== "object" || Array.isArray(val)) {
            throw validationError(`${field} must be an object`);
        }
        }
    }

    // 3. Recursively scan all fields for unwanted regex patterns
    scanObj("body", body, {
        exemptSet: new Set(exemptFields),
        blockedPatterns,
    });

    return true;
}

const scanObj = (path, value, config) => {
        if (value === null || value === undefined) return;

        // Handle Arrays recursively
        if (Array.isArray(value)) {
            value.forEach((item, index) => {
                scanObj(`${path}[${index}]`, item, config);
            });
            return;
        }

        // Handle Objects recursively
        if (typeof value === "object") {
            for (const [key, val] of Object.entries(value)) {
                if (DANGEROUS_KEYS.has(key)) {
                    throw validationError(`Invalid field key: ${key}`);
                }

                // If the field name is in the exempt list, skip scanning its value
                if (config.exemptSet.has(key)) {
                    continue;
                }

                // Check if the key itself contains unwanted patterns
                checkPatterns(key, `${path}.${key}`, config.blockedPatterns);

                scanObj(`${path}.${key}`, val, config);
            }
            return;
        }

    // Handle Strings (leaf nodes)
    if (typeof value === "string") {
        checkPatterns(value, path, config.blockedPatterns);
    }
};

const checkPatterns = (str, fieldPath, patterns) => {
  for (const regex of patterns) {
    if (regex.test(str)) {
      throw validationError(`${fieldPath} contains disallowed characters or patterns`);
    }
  }
};