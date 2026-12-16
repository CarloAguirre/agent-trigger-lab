export const result = (value) => ({ result: value });
export const error = (code, message) => ({ error: { code, message } });
export const toolText = (text, structuredContent) => result({ content: [{ type: 'text', text }], structuredContent });
export const toolUnavailable = (text) => result({ isError: true, content: [{ type: 'text', text }] });
