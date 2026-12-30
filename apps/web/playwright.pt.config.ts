import base from './playwright.config';
export default { ...base, outputDir: process.env.PT_OUT, webServer: undefined, use: { ...base.use, baseURL: 'http://localhost:4312' } };
