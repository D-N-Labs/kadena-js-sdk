export default {
  input: './openapi/chainweb.json',
  output: '.generated',
  plugins: [
    '@hey-api/client-fetch',
    '@hey-api/typescript',
    '@tanstack/react-query',
    '@tanstack/vue-query',
  ],
};
