import ts from "typescript-eslint";
export default [
  { ignores: ["**/.next/**", "**/dist/**", "**/next-env.d.ts", ".tools/**"] },
  ...ts.configs.recommended,
];
