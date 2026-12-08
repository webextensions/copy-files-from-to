/* eslint-disable no-restricted-globals -- CommonJS test file; __dirname is valid here */

const fs = require('node:fs');
const path = require('node:path');

const shell = require('shelljs');

const { rimrafSync } = require('rimraf');

const copyFilesFromTo = require('../index.js');       // eslint-disable-line no-unused-vars

// const SILENT = false; // DEV-HELPER: DEBUG-HELPER:
const SILENT = true;

// const COMMAND_TO_RUN = 'node --inspect-brk ' + path.join(__dirname, '..', 'index.js'); // DEV-HELPER: DEBUG-HELPER:
const COMMAND_TO_RUN = path.join(__dirname, '..', 'index.js');

// Runs a command and resolves once it exits (the exit code is not checked, so a failed run shows up as a file mismatch)
const runCommand = function (command, cwd) {
    return new Promise((resolve) => {
        shell.exec(
            command,
            {
                silent: SILENT,
                cwd
            },
            function (exitCode, stdout, stderr) {
                resolve({ exitCode, stdout, stderr });
            }
        );
    });
};

// Compares two files byte by byte; on a mismatch it reports both paths, both sizes and the first differing byte,
// instead of a diff of the (possibly large) file contents
expect.extend({
    toHaveSameContentsAs(actualPath, expectedPath) {
        const actual = fs.readFileSync(actualPath);
        const expected = fs.readFileSync(expectedPath);
        const pass = actual.equals(expected);
        let detail = '';
        if (!pass) {
            let index = 0;
            while (index < actual.length && index < expected.length && actual[index] === expected[index]) {
                index++;
            }
            detail = ` (sizes: ${actual.length} vs ${expected.length} bytes; first difference at byte ${index})`;
        }
        return {
            pass,
            message: () => `expected ${actualPath} ${pass ? 'not ' : ''}to have the same contents as ${expectedPath}${detail}`
        };
    }
});

describe('package', function () {
    describe('copy-files-from-to', function () {
        // If there would be an error in require, the code would not reach this point
        it('should load fine when using require', function () {
        });

        it('should be able to copy files from a json config', async function () {
            const basicUsageDir = path.join(__dirname, 'basic-usage');

            rimrafSync(path.join(basicUsageDir, 'scripts'));

            const
                consolePanelJsOriginal  = path.join(basicUsageDir, 'expected-output', 'scripts', 'console-panel', 'console-panel.js'),
                consolePanelJs          = path.join(basicUsageDir,                    'scripts', 'console-panel', 'console-panel.js'),

                consolePanelCssOriginal = path.join(basicUsageDir, 'expected-output', 'scripts', 'console-panel', 'console-panel.css'),
                consolePanelCss         = path.join(basicUsageDir,                    'scripts', 'console-panel', 'console-panel.css'),

                jqueryJsOriginal        = path.join(basicUsageDir, 'node_modules', 'jquery', 'dist', 'jquery.js'),
                jqueryJs                = path.join(basicUsageDir, 'scripts', 'jquery', 'jquery.js');

            await runCommand(COMMAND_TO_RUN, basicUsageDir);

            expect(jqueryJs).toHaveSameContentsAs(jqueryJsOriginal);
            expect(consolePanelJs).toHaveSameContentsAs(consolePanelJsOriginal);
            expect(consolePanelCss).toHaveSameContentsAs(consolePanelCssOriginal);
        });

        it('should be able to copy files from a cjson config', async function () {
            const advancedUsageDir = path.join(__dirname, 'advanced-usage');

            rimrafSync(path.join(advancedUsageDir, 'public'));
            rimrafSync(path.join(advancedUsageDir, 'scripts'));

            const
                underscoreJsOriginal   = path.join(advancedUsageDir, 'expected-output', 'scripts', 'underscore.js'),
                underscoreJs           = path.join(advancedUsageDir,                    'scripts', 'underscore.js'),

                consolePanelJsOriginal = path.join(advancedUsageDir, 'expected-output', 'scripts', 'console-panel', 'console-panel.js'),
                consolePanelJs         = path.join(advancedUsageDir,                    'scripts', 'console-panel', 'console-panel.js'),

                aJpgOriginal           = path.join(advancedUsageDir, 'expected-output', 'public', 'images', 'test-a', 'a.jpg'),
                bJpgOriginal           = path.join(advancedUsageDir, 'expected-output', 'public', 'images', 'test-b', 'b.jpg'),
                cTxtOriginal           = path.join(advancedUsageDir, 'expected-output', 'public', 'images', 'test-c', 'c.txt'),

                aJpg                   = path.join(advancedUsageDir,                    'public', 'images', 'test-a', 'a.jpg'),
                bJpg                   = path.join(advancedUsageDir,                    'public', 'images', 'test-b', 'b.jpg'),
                cTxt                   = path.join(advancedUsageDir,                    'public', 'images', 'test-c', 'c.txt'),

                aJpgFlat               = path.join(advancedUsageDir,                    'public', 'copy-to-flat-directory', 'a.jpg'),
                bJpgFlat               = path.join(advancedUsageDir,                    'public', 'copy-to-flat-directory', 'b.jpg'),
                cTxtFlat               = path.join(advancedUsageDir,                    'public', 'copy-to-flat-directory', 'c.txt');

            await runCommand(COMMAND_TO_RUN, advancedUsageDir);

            expect(underscoreJs).toHaveSameContentsAs(underscoreJsOriginal);
            expect(consolePanelJs).toHaveSameContentsAs(consolePanelJsOriginal);

            expect(aJpg).toHaveSameContentsAs(aJpgOriginal);
            expect(bJpg).toHaveSameContentsAs(bJpgOriginal);
            expect(cTxt).toHaveSameContentsAs(cTxtOriginal);

            expect(aJpgFlat).toHaveSameContentsAs(aJpgOriginal);
            expect(bJpgFlat).toHaveSameContentsAs(bJpgOriginal);
            expect(cTxtFlat).toHaveSameContentsAs(cTxtOriginal);
        });

        it('should be able to copy a file in custom mode', async function () {
            const dirToUse = path.join(__dirname, 'test-copy-file-in-custom-mode');

            rimrafSync(path.join(dirToUse, 'scripts'));

            const
                underscoreJsMapOriginal = path.join(dirToUse, 'expected-output', 'scripts', 'underscore.js.map'),
                underscoreJsMap         = path.join(dirToUse,                    'scripts', 'underscore.js.map');

            await runCommand(COMMAND_TO_RUN + ' --mode pre-production', dirToUse);

            expect(underscoreJsMap).toHaveSameContentsAs(underscoreJsMapOriginal);
        });

        it('should be able to copy files from parent folder', async function () {
            const testCopyFilesFromParentFolderDir = path.join(__dirname, 'test-copy-files-from-parent-folder');
            const cwdToUse = path.join(testCopyFilesFromParentFolderDir, 'folder-input-1', 'folder-input-2');

            rimrafSync(path.join(testCopyFilesFromParentFolderDir, 'dest'));

            const
                consolePanelJsOriginal  = path.join(testCopyFilesFromParentFolderDir, 'code', 'console-panel.js'),
                consolePanelCssOriginal = path.join(testCopyFilesFromParentFolderDir, 'code', 'console-panel.css'),

                consolePanelJsGlob1     = path.join(testCopyFilesFromParentFolderDir, 'dest', 'folder-output-1', 'console-panel.js'),
                consolePanelCssGlob1    = path.join(testCopyFilesFromParentFolderDir, 'dest', 'folder-output-1', 'console-panel.css'),

                consolePanelJsGlob2     = path.join(testCopyFilesFromParentFolderDir, 'dest', 'folder-output-2', 'console-panel.js'),
                consolePanelCssGlob2    = path.join(testCopyFilesFromParentFolderDir, 'dest', 'folder-output-2', 'console-panel.css');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(consolePanelJsGlob1).toHaveSameContentsAs(consolePanelJsOriginal);
            expect(consolePanelCssGlob1).toHaveSameContentsAs(consolePanelCssOriginal);

            expect(consolePanelJsGlob2).toHaveSameContentsAs(consolePanelJsOriginal);
            expect(consolePanelCssGlob2).toHaveSameContentsAs(consolePanelCssOriginal);
        });

        it('should be able to read copy instructions from package.json file as a fallback', async function () {
            const cwdToUse = path.join(__dirname, 'test-copy-instructions-from-package-json');

            rimrafSync(path.join(cwdToUse, 'scripts'));

            // There are multiple files which are being copied, but we need to test only one of them to verify
            // if instructions are being read from package.json file
            const
                jqueryJsOriginal = path.join(cwdToUse, 'node_modules', 'jquery', 'dist', 'jquery.js'),
                jqueryJs         = path.join(cwdToUse, 'scripts', 'jquery', 'jquery.js');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(jqueryJs).toHaveSameContentsAs(jqueryJsOriginal);
        });

        it('should be able to copy a directory', async function () {
            const testCopyDirectory = path.join(__dirname, 'test-copy-directory');
            const cwdToUse = testCopyDirectory;

            rimrafSync(path.join(cwdToUse, 'target-dir'));

            const
                dir1File1Source  = path.join(testCopyDirectory, 'source-dir', 'dir1', 'file1.txt'),
                dir1File2Source  = path.join(testCopyDirectory, 'source-dir', 'dir1', 'file2.txt'),
                dir2File1Source  = path.join(testCopyDirectory, 'source-dir', 'dir2', 'file1.txt'),
                dir2File2Source  = path.join(testCopyDirectory, 'source-dir', 'dir2', 'file2.txt');

            const
                dir1File1Target = path.join(testCopyDirectory, 'target-dir', 'dir1', 'file1.txt'),
                dir1File2Target = path.join(testCopyDirectory, 'target-dir', 'dir1', 'file2.txt'),
                dir2File1Target = path.join(testCopyDirectory, 'target-dir', 'dir2', 'file1.txt'),
                dir2File2Target = path.join(testCopyDirectory, 'target-dir', 'dir2', 'file2.txt');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(dir1File1Target).toHaveSameContentsAs(dir1File1Source);
            expect(dir1File2Target).toHaveSameContentsAs(dir1File2Source);

            expect(dir2File1Target).toHaveSameContentsAs(dir2File1Source);
            expect(dir2File2Target).toHaveSameContentsAs(dir2File2Source);
        });

        it('should be able to copy files to a directory', async function () {
            const testDir = path.join(__dirname, 'test-copy-files-to-a-directory');
            const cwdToUse = testDir;

            rimrafSync(path.join(cwdToUse, 'target-dir'));

            const
                file1TxtSource  = path.join(testDir, 'source-dir', 'file1.txt'),
                file2TxtSource  = path.join(testDir, 'source-dir', 'file2.txt'),
                readme1MdSource  = path.join(testDir, 'source-dir', 'readme1.md'),
                readme2MdSource  = path.join(testDir, 'source-dir', 'readme2.md'),
                webFileSource = path.join(testDir, 'expected-output', 'console-panel.js');

            const
                file1TxtTarget = path.join(testDir, 'target-dir', 'file1.txt'),
                file2TxtTarget = path.join(testDir, 'target-dir', 'file2.txt'),
                readme1MdTarget = path.join(testDir, 'target-dir', 'readme1.md'),
                readme2MdTarget = path.join(testDir, 'target-dir', 'readme2.md'),
                webFileTarget = path.join(testDir, 'target-dir', 'remote', 'console-panel.js');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(file1TxtTarget).toHaveSameContentsAs(file1TxtSource);
            expect(file2TxtTarget).toHaveSameContentsAs(file2TxtSource);

            expect(readme1MdTarget).toHaveSameContentsAs(readme1MdSource);
            expect(readme2MdTarget).toHaveSameContentsAs(readme2MdSource);

            expect(webFileTarget).toHaveSameContentsAs(webFileSource);
        });

        it('should be able to minify a JS file', async function () {
            const testDir = path.join(__dirname, 'test-minify-js');
            const cwdToUse = testDir;

            rimrafSync(path.join(cwdToUse, 'dist'));

            const
                consolePanelJsOriginal = path.join(testDir, 'expected-output', 'dist', 'console-panel.js'),
                consolePanelJs         = path.join(testDir, 'dist', 'console-panel.js');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(consolePanelJs).toHaveSameContentsAs(consolePanelJsOriginal);
        });

        it('should be able to minify a JS file when minifyJs is set via toMode', async function () {
            const testDir = path.join(__dirname, 'test-minify-js-via-to-mode');
            const cwdToUse = testDir;

            rimrafSync(path.join(cwdToUse, 'dist'));

            const
                sampleJsOriginal = path.join(testDir, 'expected-output', 'dist', 'sample.js'),
                sampleJs         = path.join(testDir, 'dist', 'sample.js');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(sampleJs).toHaveSameContentsAs(sampleJsOriginal);
        });

        it('should be able to minify a JS file with custom terser options', async function () {
            const testDir = path.join(__dirname, 'test-minify-js-with-terser-options');
            const cwdToUse = testDir;

            rimrafSync(path.join(cwdToUse, 'dist'));

            const
                consolePanelJsOriginal = path.join(testDir, 'expected-output', 'dist', 'console-panel.js'),
                consolePanelJs         = path.join(testDir, 'dist', 'console-panel.js');

            await runCommand(COMMAND_TO_RUN, cwdToUse);

            expect(consolePanelJs).toHaveSameContentsAs(consolePanelJsOriginal);
        });
    });
});
