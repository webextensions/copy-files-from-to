const path = require('node:path'),
    fs = require('node:fs');

const axios = require('axios'),
    mkdirp = require('mkdirp'),
    { minify: minifyViaTerser } = require('terser'),
    isUtf8 = require('is-utf8');

const unixify = require('unixify');

const { createNoteDownInstance } = require('note-down');
const logger = createNoteDownInstance();
logger.removeOption('showLogLine');
const chalk = logger.chalk;

const utils = {
    logger,

    // https://github.com/sindresorhus/strip-bom/blob/f01a9435b8e7d31bb2bd757e67436d0a1864db0e/index.js
    // Catches EFBBBF (UTF-8 BOM) because the buffer-to-string
    // conversion translates it to FEFF (UTF-16 BOM)
    stripBom: function (string) {
        if (string.codePointAt(0) === 0xFEFF) {
            return string.slice(1);
        }
        return string;
    },

    getEncoding: function (contents) {
        return isUtf8(contents) ? 'utf8' : 'binary';
    },
    getColoredTypeString: function (encoding) {
        switch (encoding) {
            case 'remote': {
                return chalk.cyan('remote');
            }
            case 'binary': {
                return chalk.yellow('binary');
            }
            case 'utf8': {
                return ' utf8 ';
            }
            default: {
                return chalk.red(encoding);
            }
        }
    },
    isRemoteResource: function (resourcePath) {
        return (
            resourcePath.indexOf('https://') === 0 ||
            resourcePath.indexOf('http://') === 0 ||
            resourcePath.indexOf('ftp://') === 0
        );
    },
    getRelativePath: function (wrt, fullPath) {
        if (utils.isRemoteResource(fullPath)) {
            return fullPath;
        }
        return unixify(path.relative(wrt, fullPath));
    },

    exitWithError: function (e, errMsg) {
        if (errMsg) {
            logger.log(chalk.magenta(errMsg));
        }
        if (e) {
            logger.error(e);
        }
        // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
        process.exit(1);
    },

    // Returns true/false/<defaultValue>
    booleanIntention: function (val, defaultValue) {
        if (val === undefined) {
            return defaultValue;
        } else {
            return !!val;
        }
    },

    ensureDirectoryExistence: function (dirPath) {
        const dirname = unixify(
            dirPath.at(-1) === '/' ?
                path.normalize(dirPath) :
                path.dirname(dirPath)
        );
        if (!fs.existsSync(dirPath)) {
            try {
                mkdirp.sync(dirname);
            } catch (e) {
                logger.error('\n' + chalk.bold.underline('Error:'));
                logger.error('Unable to create directory ' + dirname);

                logger.error('\n' + chalk.bold.underline('Error details:'));
                logger.error(e);

                // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
                process.exit(1);
            }
        }
    },

    additionalProcessing: async function (additionalOptions, code) {
        const needsMinify = additionalOptions.needsMinify;
        const minifyJsTerserOptions = additionalOptions.minifyJsTerserOptions;
        const removeSourceMappingURL = additionalOptions.removeSourceMappingURL;
        const data = {};

        if (removeSourceMappingURL) {
            // LAZY: This approach is simple enough and seems to work well for the common known cases.
            //       As and when any issues are encountered, this code can be improved.
            code = String(code).split('//# sourceMappingURL=', 1)[0];
            data.consoleCommand ||= {};
            data.consoleCommand.sourceMappingUrl = 'Note: Removed "sourceMappingURL"';
        }

        if (needsMinify) {
            const terserOptionsToUse = (
                minifyJsTerserOptions ||
                // Equivalent to: terser <source> --compress sequences=false --format semicolons=false --output <destination>
                {
                    compress: {
                        sequences: false
                    },
                    mangle: false,
                    format: {
                        semicolons: false
                    }
                }
            );

            if (typeof ((terserOptionsToUse || {}).format || {}).comments === 'undefined') {
                try {
                    terserOptionsToUse.format ||= {};
                    terserOptionsToUse.format.comments = function (_, comment) {
                        return (
                            comment.value.charAt(0) === '!' ||
                            /cc_on|copyright|license|preserve/i.test(comment.value)
                        );

                        // if (comment.type === 'comment2') { // multiline comment
                        //     return /@preserve|@license|@cc_on/i.test(comment.value);
                        // } else if (comment.type === 'comment1') { // single line comment
                        //     if (comment.value.indexOf('!') === 0) {
                        //         return true;
                        //     } else {
                        //         return /@preserve|@license|@cc_on/i.test(comment.value);
                        //     }
                        // } else {
                        //     return false;
                        // }
                    };
                } catch (e) {
                    logger.error('Error: Unable to set terser options for preserving code comments. Please check your configuration.');
                    logger.error(e);

                    // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
                    process.exit(1);
                }
            }
            const result = await minifyViaTerser(
                String(code),
                terserOptionsToUse
            );
            let consoleCommand;
            if (minifyJsTerserOptions) {
                consoleCommand = 'terser.minify() with options ' + JSON.stringify(minifyJsTerserOptions);
            } else {
                consoleCommand = 'terser <source> --compress sequences=false --format semicolons=false --output <destination>';
            }

            data.code = result.code || code;
            data.consoleCommand ||= {};
            data.consoleCommand.minifyJs = consoleCommand;
        } else {
            data.code = code;
        }

        return data;
    },

    readContents: function (sourceFullPath, cb) {
        if (utils.isRemoteResource(sourceFullPath)) {
            (async function () {
                try {
                    const response = await axios({
                        method: 'get',
                        url: sourceFullPath,
                        responseType: 'arraybuffer',
                        timeout: 30000
                    });
                    if (response.status === 200) {
                        cb(null, response.data, 'remote');
                    } else {
                        cb('Unexpected statusCode (' + response.status + ') for response of: ' + sourceFullPath);
                    }
                } catch (err) {
                    cb(err);
                }
            })();
        } else {
            try {
                const rawContents = fs.readFileSync(sourceFullPath);
                const encoding = utils.getEncoding(rawContents);
                const contents = encoding === 'binary' ?
                    rawContents :
                    rawContents.toString('utf8');
                cb(null, contents, encoding);
            } catch (e) {
                cb(e);
            }
        }
    }
};

module.exports = utils;
