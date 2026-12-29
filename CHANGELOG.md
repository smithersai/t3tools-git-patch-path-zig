# Changelog

## 0.1.0

Initial release of the UTF-8 token reader, writer and JSON batch command.
Compatibility targets [T3 revision 7434e4a](https://github.com/smithersai/t3code/blob/7434e4a745eb8b909aee6764d48bc51d79f9451e/packages/shared/src/gitPatchPath.ts).
Keep the current patch parser and compare individual tokens before changing
a consumer. Removing the new import and its dependency restores the original
path handling. The package writes no application state.
