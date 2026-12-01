import antfu from "@antfu/eslint-config";
import perfectionist from "eslint-plugin-perfectionist";

export default antfu({
  formatters: true,
  ignores: ["app/**", "**/dist/**", "e2e/test-results/**", "e2e/playwright-report/**"],
  react: true,
  stylistic: {
    indent: 2,
    quotes: "double",
    semi: true,
  },
  type: "app",
  typescript: true,
}, {
  rules: perfectionist.configs["recommended-alphabetical"].rules,
}, {
  rules: {
    "unicorn/filename-case": ["error", {
      case: "kebabCase",
      ignore: ["README.md"],
    }],
  },
}, {
  files: ["**/*.md/**"],
  rules: {
    "react-refresh/only-export-components": "off",
  },
});
