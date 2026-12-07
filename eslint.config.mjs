import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: ["design/**", ".next/**", "node_modules/**", "src/generated/**"] },
];

export default config;
