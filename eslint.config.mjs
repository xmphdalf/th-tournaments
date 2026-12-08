import next from "eslint-config-next";

const config = [
  ...next,
  {
    ignores: [
      "design/**",
      ".next/**",
      "node_modules/**",
      "src/generated/**",
      "public/api-explorer/vendor/**",
    ],
  },
];

export default config;
