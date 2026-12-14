// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    rules: {
      // NativeWind's Pressable drops function styles, so the button renders unstyled
      // (invisible text on the dark background). Use <Press> from "@/components/ui/press".
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name='Pressable'] > JSXAttribute[name.name='style'] > JSXExpressionContainer > ArrowFunctionExpression",
          message: "NativeWind drops Pressable function styles; use <Press> from @/components/ui/press.",
        },
      ],
    },
  },
]);
