const path = require('node:path'),
    fs = require('node:fs');

const async = require('async'),
    _ = require('lodash'),
    fastGlob = require('fast-glob'),
    globParent = require('glob-parent').default,
    isGlob = require('is-glob'),
    md5 = require('md5');

const unixify = require('unixify');

const utils = require('./utils.js');
const logger = utils.logger;
const chalk = logger.chalk;

const packageJson = require('./package.json');

const getNeedsMinify = function (copyFile, copyFilesSettings) {
    let minifyJs = utils.booleanIntention(copyFilesSettings.minifyJs, false);

    const { toMode } = copyFile;
    if (
        toMode !== null &&
        typeof toMode === 'object' &&
        toMode.minifyJs !== undefined &&
        toMode.minifyJs !== null
    ) {
        minifyJs = utils.booleanIntention(toMode.minifyJs, minifyJs);
    }

    if (copyFile && copyFile.minifyJs !== undefined && copyFile.minifyJs !== null) {
        minifyJs = utils.booleanIntention(copyFile.minifyJs, minifyJs);
    }

    const {
        from,
        to
    } = copyFile;
    if (from.match(/\.js$/) || to.match(/\.js$/)) {
        // If "from" or "to" path ends with ".js", that indicates that it is a JS file
        // So, retain the minify setting.
        // It is a "do nothing" block
    } else {
        // It does not seem to be a JS file. So, don't minify it.
        minifyJs = false;
    }

    return minifyJs;
};

const main = function (params) {
    const paramVerbose = params.paramVerbose;
    const paramOutdated = params.paramOutdated;
    const paramWhenFileExists = params.paramWhenFileExists;
    const cwd = params.cwd || unixify(process.cwd());
    let copyFiles = params.copyFiles || [];
    const copyFilesSettings = params.copyFilesSettings || {};
    const bail = copyFilesSettings.bail || false; // TODO: Document this feature
    const configFileSourceDirectory = params.configFileSourceDirectory || cwd;
    const mode = params.mode || 'default';

    // ".only" is useful for debugging (This feature is not mentioned in documentation)
    copyFiles = (function (copyFiles) {
        const copyFilesWithOnly = [];

        for (const copyFile of copyFiles) {
            if (copyFile.only) {
                copyFilesWithOnly.push(copyFile);
            }
        }

        if (copyFilesWithOnly.length) {
            return copyFilesWithOnly;
        } else {
            return copyFiles;
        }
    }(copyFiles));

    if (paramOutdated) {
        const arrFromAndLatest = [];

        for (const copyFile of copyFiles) {
            const from = copyFile.from;
            if (!(from && typeof from === 'object')) {
                continue;
            }
            const modes = Object.keys(from);
            for (const thisMode of modes) {
                const fromMode = from[thisMode];
                if (!(fromMode.src && fromMode.latest)) {
                    continue;
                }
                const ob = {
                    src: fromMode.src,
                    latest: fromMode.latest
                };
                arrFromAndLatest.push(ob);
            }
        }

        if (paramVerbose) {
            logger.verbose('Need to check for updates for the following entries:');
            logger.verbose(JSON.stringify(arrFromAndLatest, null, ' '.repeat(4)));
        }

        const compareSrcAndLatest = function (arrSrcAndLatest) {
            async.eachLimit(
                arrSrcAndLatest,
                8,
                function (srcAndLatest, callback) {
                    const resourceSrc = srcAndLatest.src;
                    let resourceSrcContents = null;
                    const resourceLatest = srcAndLatest.latest;
                    let resourceLatestContents = null;

                    async.parallel(
                        [
                            function (cb) {
                                utils.readContents(resourceSrc, function (err, contents, encoding) {
                                    if (err) {
                                        logger.error(' ✗ Could not read: ' + resourceSrc);
                                    } else {
                                        if (encoding === 'binary')
                                            resourceSrcContents = md5(contents);
                                        else
                                            resourceSrcContents = contents;
                                    }
                                    cb();
                                });
                            },
                            function (cb) {
                                utils.readContents(resourceLatest, function (err, contents, encoding) {
                                    if (err) {
                                        logger.error(' ✗ (Could not read) ' + chalk.gray(resourceLatest));
                                    } else {
                                        if (encoding === 'binary')
                                            resourceLatestContents = md5(contents);
                                        else
                                            resourceLatestContents = contents;
                                    }
                                    cb();
                                });
                            }
                        ],
                        function () {
                            if (resourceSrcContents !== null && resourceLatestContents !== null) {
                                if (String(resourceSrcContents) === String(resourceLatestContents)) {
                                    logger.success(' ✔' + chalk.gray(' (Up to date) ' + resourceSrc));
                                } else {
                                    logger.warn(' 🔃 ("src" is outdated w.r.t. "latest") ' + chalk.gray(resourceSrc));
                                }
                            }
                            callback();
                        }
                    );
                }
            );
        };

        if (arrFromAndLatest.length) {
            compareSrcAndLatest(arrFromAndLatest);
        } else {
            logger.warn('There are no "from" entries for which "from.<mode>.src" file needs to be compared with "from.<mode>.latest" file.');
        }
    } else {
        const WHEN_FILE_EXISTS_NOTIFY_ABOUT_AVAILABLE_CHANGE = 'notify-about-available-change',
            WHEN_FILE_EXISTS_OVERWRITE = 'overwrite',
            WHEN_FILE_EXISTS_DO_NOTHING = 'do-nothing',
            WHEN_FILE_EXISTS_VALUES = new Set([
                WHEN_FILE_EXISTS_NOTIFY_ABOUT_AVAILABLE_CHANGE,
                WHEN_FILE_EXISTS_OVERWRITE,
                WHEN_FILE_EXISTS_DO_NOTHING
            ]);
        let whenFileExists = paramWhenFileExists;
        if (!WHEN_FILE_EXISTS_VALUES.has(whenFileExists)) {
            whenFileExists = copyFilesSettings.whenFileExists;
            if (!WHEN_FILE_EXISTS_VALUES.has(whenFileExists)) {
                whenFileExists = WHEN_FILE_EXISTS_DO_NOTHING;
            }
        }
        const overwriteIfFileAlreadyExists = (whenFileExists === WHEN_FILE_EXISTS_OVERWRITE),
            notifyAboutAvailableChange = (whenFileExists === WHEN_FILE_EXISTS_NOTIFY_ABOUT_AVAILABLE_CHANGE);

        let warningsEncountered = 0;

        copyFiles = copyFiles.map(function normalizeData(copyFile) {
            let latest = null;
            let from = null,
                skipFrom = null;
            if (typeof copyFile.from === 'string' || Array.isArray(copyFile.from)) {
                from = copyFile.from;
            } else {
                const fromMode = copyFile.from[mode] || copyFile.from['default'] || {};
                if (typeof fromMode === 'string') {
                    from = fromMode;
                } else {
                    from = fromMode.src;
                    skipFrom = !!fromMode.skip;
                    latest = fromMode.latest;
                }
            }

            let to,
                skipTo = null,
                removeSourceMappingURL = null,
                toMode = null;
            if (typeof copyFile.to === 'string') {
                to = copyFile.to;
            } else {
                toMode = copyFile.to[mode] || copyFile.to['default'] || {};
                if (typeof toMode === 'string') {
                    to = toMode;
                } else {
                    to = toMode.dest;
                    skipTo = !!toMode.skip;
                }

                if (typeof toMode === 'object' && toMode.removeSourceMappingURL !== undefined) {
                    removeSourceMappingURL = utils.booleanIntention(toMode.removeSourceMappingURL, false);
                } else {
                    removeSourceMappingURL = utils.booleanIntention(copyFilesSettings.removeSourceMappingURL, false);
                }
            }

            if (isGlob(to)) {
                warningsEncountered++;
                logger.log('');
                logger.warn('The "to" entries should not be a "glob" pattern. ' + chalk.blue('(Reference: https://github.com/isaacs/node-glob#glob-primer)'));

                to = null;
            }

            let toFlat = null;
            if (copyFile.toFlat) {
                toFlat = true;
            }

            if (typeof to === 'string' && (typeof from === 'string' || Array.isArray(from))) {
                return {
                    intendedFrom: from,
                    intendedTo: to,
                    latest,
                    from: (function () {
                        if (utils.isRemoteResource(from)) {
                            return from;
                        }
                        if (Array.isArray(from)) {
                            // If array, it's a glob instruction. Any objects are
                            const globPatterns = [];
                            const globSettings = {};
                            for (const globPart of from) {
                                if (typeof globPart === 'string') {
                                    if (globPart.charAt(0) === '!') {
                                        const negatedGlobPart = unixify(path.join(configFileSourceDirectory, globPart.slice(1)));
                                        globPatterns.push('!' + negatedGlobPart);
                                    } else {
                                        globPatterns.push(unixify(path.join(configFileSourceDirectory, globPart)));
                                    }
                                } else {
                                    Object.assign(globSettings, globPart);
                                }
                            }
                            return {
                                globPatterns,
                                globSettings
                            };
                        }
                        return unixify(path.join(configFileSourceDirectory, from));
                    }()),
                    to: (
                        (to.at(-1) === '/') ?
                            unixify(path.join(configFileSourceDirectory, to)) + '/' :
                            unixify(path.join(configFileSourceDirectory, to))
                    ),
                    toFlat,
                    removeSourceMappingURL,
                    toMode
                };
            } else {
                if (
                    (typeof from !== 'string' && !skipFrom) ||
                    (typeof to !== 'string' && !skipTo)
                ) {
                    warningsEncountered++;
                    if (warningsEncountered === 1) {   // Show this only once
                        logger.log('');
                        logger.warn('Some entries will not be considered in the current mode (' + mode + ').');
                    }

                    logger.log('');

                    const applicableModesForSkip = _.uniq(['"default"', '"' + mode + '"']).join(' / ');
                    if (typeof from !== 'string' && !skipFrom) {
                        const fromValuesToCheck = _.uniq([
                            '"from"',
                            '"from.default"',
                            '"from.default.src"',
                            '"from.' + mode + '"',
                            '"from.' + mode + '.src"'
                        ]).join(' / ');
                        logger.warn('    Please ensure that the value for ' + fromValuesToCheck + ' is a string.');
                        logger.warn('    Otherwise, add ' + chalk.blue('"skip": true') + ' under "from" for mode: ' + applicableModesForSkip);
                    }
                    if (typeof to !== 'string' && !skipTo) {
                        const toValuesToCheck = _.uniq([
                            '"to"',
                            '"to.default"',
                            '"to.default.dest"',
                            '"to.' + mode + '"',
                            '"to.' + mode + '.dest"'
                        ]).join(' / ');
                        logger.warn('    Please ensure that the value for ' + toValuesToCheck + ' is a string.');
                        logger.warn('    Otherwise, add ' + chalk.blue('"skip": true') + ' under "to" for mode: ' + applicableModesForSkip);
                    }

                    logger.warn(' '.repeat(4) + JSON.stringify(copyFile, null, ' '.repeat(4)).replaceAll('\n', '\n    '));
                }

                return null;
            }
        });

        copyFiles = (function () {
            const arr = [];
            for (const copyFile of copyFiles) {
                if (!(copyFile && copyFile.from)) {
                    continue;
                }

                const entries = (function () {
                    if (
                        typeof copyFile.from === 'string' &&
                        !utils.isRemoteResource(copyFile.from)
                    ) {
                        // https://stackoverflow.com/questions/15630770/node-js-check-if-path-is-file-or-directory/15630832#15630832
                        const flagDirExists = (
                            fs.existsSync(copyFile.from) &&
                            fs.lstatSync(copyFile.from).isDirectory()
                        );
                        if (flagDirExists) {
                            copyFile.from = path.resolve(copyFile.from, '**/*');
                            copyFile.flagFromIsDirectory = true;
                        }
                    }

                    if (typeof copyFile.from === 'string' && isGlob(copyFile.from)) {
                        // TODO: Find a better way to escape the glob pattern; Ref: https://github.com/webextensions/copy-files-from-to/issues/21
                        const escapedCopyFileFrom = copyFile.from.replaceAll('(', String.raw`\(`);
                        return fastGlob.sync([escapedCopyFileFrom], { dot: !copyFilesSettings.ignoreDotFilesAndFolders });
                    } else if (copyFile.from.globPatterns) {
                        // TODO: Find a better way to escape the glob pattern; Ref: https://github.com/webextensions/copy-files-from-to/issues/21
                        const escapedCopyFileFromGlobPatterns = copyFile.from.globPatterns.map( (globPattern) => globPattern.replaceAll('(', String.raw`\(`) );
                        return fastGlob.sync(
                            escapedCopyFileFromGlobPatterns,
                            Object.assign({ dot: !copyFilesSettings.ignoreDotFilesAndFolders }, copyFile.from.globSettings)
                        );
                    } else {
                        return null;
                    }
                }());
                if (entries && entries.length) {
                    for (const entry of entries) {
                        // eslint-disable-next-line unicorn/prefer-structured-clone -- structuredClone throws on function-valued options from programmatic callers; the JSON copy drops them
                        const ob = JSON.parse(JSON.stringify(copyFile));
                        ob.from = entry;

                        let intendedFrom = ob.intendedFrom;
                        if (Array.isArray(intendedFrom)) {
                            intendedFrom = intendedFrom[0];
                        }
                        const globBaseDirectory = path.join(
                            configFileSourceDirectory,
                            globParent(intendedFrom)
                        );
                        let targetTo = unixify(
                            path.relative(
                                globBaseDirectory,
                                ob.from
                            )
                        );
                        if (ob.flagFromIsDirectory) {
                            targetTo = path.relative(path.join(path.dirname(targetTo), '..'), targetTo);
                        }
                        if (copyFile.toFlat) {
                            const fileName = path.basename(targetTo);
                            targetTo = fileName;
                        }

                        ob.to = unixify(
                            path.join(
                                ob.to,
                                targetTo
                            )
                        );
                        arr.push(ob);
                    }
                } else {
                    if (copyFile.from.globPatterns) {
                        // do nothing
                    } else {
                        arr.push(copyFile);
                    }
                }
            }
            return arr;
        }());

        copyFiles = copyFiles.map((copyFile) => {
            if (
                copyFile.to.at(-1) === '/' &&
                !isGlob(copyFile.intendedFrom)
            ) {
                copyFile.to = path.join(copyFile.to, path.basename(copyFile.from));
            }
            return copyFile;
        });

        const writeContents = function (copyFile, options, cb) {
            let to = copyFile.to;
            const intendedFrom = copyFile.intendedFrom;
            const contents = options.contents,
                consoleCommand = options.consoleCommand,
                overwriteIfFileAlreadyExists = options.overwriteIfFileAlreadyExists;

            utils.ensureDirectoryExistence(to);

            const fileExists = fs.existsSync(to),
                fileDoesNotExist = !fileExists;

            let avoidedFileOverwrite;
            let finalPath = '';
            if (
                fileDoesNotExist ||
                (fileExists && overwriteIfFileAlreadyExists)
            ) {
                try {
                    if (to.at(-1) === '/') {
                        const stats = fs.statSync(to);
                        if (stats.isDirectory()) {
                            if (typeof intendedFrom === 'string' && !isGlob(intendedFrom)) {
                                const fileName = path.basename(intendedFrom);
                                to = unixify(path.join(to, fileName));
                            }
                        }
                    }

                    fs.writeFileSync(to, contents, copyFile.encoding === 'binary' ? null : 'utf8');
                    finalPath = to;
                } catch (e) {
                    cb(e, null, finalPath || to);
                    return;
                }
                if (copyFilesSettings.addReferenceToSourceOfOrigin) {
                    let sourceDetails = intendedFrom;
                    if (consoleCommand) {
                        if (consoleCommand.sourceMappingUrl) {
                            sourceDetails += '\n\n' + consoleCommand.sourceMappingUrl;
                        }
                        if (consoleCommand.minifyJs) {
                            sourceDetails += '\n\n' + consoleCommand.minifyJs;
                        }
                    }

                    /*
                    TODO: Handle error scenario for this ".writeFileSync()" operation.
                          Not handling it yet because for all practical use-cases, if
                          the code has been able to write the "to" file, then it should
                          be able to write the "<to>.source.txt" file
                    */
                    fs.writeFileSync(to + '.source.txt', sourceDetails, 'utf8');
                }
                avoidedFileOverwrite = false;
            } else {
                avoidedFileOverwrite = true;
            }
            cb(null, avoidedFileOverwrite, finalPath || to);
        };

        const checkForAvailableChange = function (copyFile, contentsOfFrom, config, cb) {
            const notifyAboutAvailableChange = config.notifyAboutAvailableChange;

            if (notifyAboutAvailableChange) {
                const to = copyFile.to;
                utils.readContents(to, function (err, contentsOfTo, encoding) {
                    if (err) {
                        cb(chalk.red(' (unable to read "to.<mode>.dest" file at path ' + to + ')'));
                        warningsEncountered++;
                    } else {
                        copyFile.encoding = encoding;
                        const minifyJsTerserOptions = copyFilesSettings.minifyJsTerserOptions;
                        const removeSourceMappingURL = copyFile.removeSourceMappingURL;

                        (async function () {
                            const needsMinify = getNeedsMinify(copyFile, copyFilesSettings);
                            const response = await utils.additionalProcessing({
                                needsMinify,
                                minifyJsTerserOptions,
                                removeSourceMappingURL
                            }, contentsOfFrom);
                            const processedCode = response.code;

                            if (copyFile.encoding === 'binary') {
                                // Only run resource-intensive md5 on binary files
                                if (md5(processedCode) === md5(contentsOfTo)) {
                                    cb(chalk.gray(' (up to date)'));
                                } else {
                                    cb(chalk.yellow(' (md5 update is available)'));
                                }
                            } else {
                                if (String(processedCode) === contentsOfTo) {
                                    cb(chalk.gray(' (up to date)'));
                                } else {
                                    cb(chalk.yellow(' (update is available)'));
                                }
                            }
                        })();
                    }
                });
            } else {
                cb();
            }
        };

        const preWriteOperations = function (copyFile, contents, cb) {
            const minifyJsTerserOptions = copyFilesSettings.minifyJsTerserOptions;
            const removeSourceMappingURL = copyFile.removeSourceMappingURL;
            (async function () {
                const needsMinify = getNeedsMinify(copyFile, copyFilesSettings);
                const response = await utils.additionalProcessing({
                    needsMinify,
                    minifyJsTerserOptions,
                    removeSourceMappingURL
                }, contents);

                const processedCode = response.code;
                const consoleCommand = response.consoleCommand;

                const data = {};
                data.contentsAfterPreWriteOperations = processedCode;
                if (consoleCommand) {
                    if (consoleCommand.minifyJs) {
                        consoleCommand.minifyJs = (
                            '$ ' + consoleCommand.minifyJs +
                            '\n' +
                            '\nWhere:' +
                            '\n    terser = npm install -g terser@' + packageJson.dependencies['terser'] +
                            '\n    <source> = File ' + copyFile.intendedFrom +
                            '\n    <destination> = File ./' + path.basename(copyFile.intendedTo) +
                            '\n'
                        );
                    }

                    data.consoleCommand = consoleCommand;
                }

                cb(data);
            })();
        };

        const postWriteOperations = function (copyFile, originalContents, contentsAfterPreWriteOperations, config, cb) {
            checkForAvailableChange(copyFile, originalContents, config, function (status) {
                cb(status);
            });
        };

        const doCopyFile = function (copyFile, cb) {
            const from = copyFile.from,
                to = copyFile.to;

            const printFrom = ' ' + chalk.gray(utils.getRelativePath(cwd, from));
            const printFromToOriginal = ' ' + chalk.gray(utils.getRelativePath(cwd, to));

            const successMessage = ' ' + chalk.green('✔') + ' Copied ',
                successMessageAvoidedFileOverwrite = ' ' + chalk.green('✔') + chalk.gray(' Already exists'),
                errorMessageCouldNotReadFromSrc = ' ' + chalk.red('✗') + ' Could not read',
                errorMessageFailedToCopy = ' ' + chalk.red('✗') + ' Failed to copy';

            const destFileExists = fs.existsSync(to),
                destFileDoesNotExist = !destFileExists;
            if (
                destFileDoesNotExist ||
                (
                    destFileExists &&
                    (
                        overwriteIfFileAlreadyExists ||
                        notifyAboutAvailableChange
                    )
                )
            ) {
                utils.readContents(copyFile.from, function (err, contentsOfFrom, encoding) {
                    if (err) {
                        warningsEncountered++;
                        if (destFileExists && notifyAboutAvailableChange) {
                            logger.error(errorMessageCouldNotReadFromSrc + printFrom);
                        } else {
                            logger.error(errorMessageFailedToCopy + printFrom + ' to' + printFromToOriginal);
                            if (bail) {
                                logger.error(`An error occurred in reading file (From: ${copyFile.from} ; To: ${copyFile.to}).`);
                                logger.error('Exiting the copy-files-from-to operation with exit code 1 since the "bail" option was set.');
                                // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
                                process.exit(1);
                            }
                        }
                        cb();
                        return;
                    }
                    copyFile.encoding = encoding;
                    const typeString = `[${utils.getColoredTypeString(encoding)}]`;

                    preWriteOperations(copyFile, contentsOfFrom, function (options) {
                        const contentsAfterPreWriteOperations = options.contentsAfterPreWriteOperations,
                            consoleCommand = options.consoleCommand;
                        writeContents(
                            copyFile,
                            {
                                contents: contentsAfterPreWriteOperations,
                                consoleCommand,
                                overwriteIfFileAlreadyExists
                            },
                            function (err, avoidedFileOverwrite, finalPath) {
                                if (err) {
                                    warningsEncountered++;
                                    let printTo;
                                    try {
                                        printTo = chalk.gray(utils.getRelativePath(cwd, finalPath));
                                    } catch (e) { // eslint-disable-line no-unused-vars
                                        // do nothing
                                    }
                                    const printFromTo = printFrom + ' to ' + printTo;

                                    logger.error(errorMessageFailedToCopy + printFromTo);
                                    if (bail) {
                                        logger.error(`An error occurred in writing file (From: ${copyFile.from} ; To: ${copyFile.to}).`);
                                        logger.error('Exiting the copy-files-from-to operation with exit code 1 since the "bail" option was set.');
                                        // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
                                        process.exit(1);
                                    }
                                    cb();
                                    return;
                                } else {
                                    const printTo = ' ' + chalk.gray(utils.getRelativePath(cwd, finalPath));
                                    const printFromTo = printFrom + ' to' + printTo;

                                    postWriteOperations(
                                        copyFile,
                                        contentsOfFrom,
                                        contentsAfterPreWriteOperations,
                                        {
                                            notifyAboutAvailableChange
                                        },
                                        function (appendToSuccessMessage = '') {
                                            if (avoidedFileOverwrite) {
                                                logger.log(successMessageAvoidedFileOverwrite + appendToSuccessMessage + printTo);
                                            } else {
                                                // Copying value of "destFileDoesNotExist" to "destFileDidNotExist" since that has a better
                                                // sematic name for the given context
                                                const destFileDidNotExist = destFileDoesNotExist;
                                                if (destFileDidNotExist) {
                                                    logger.log(successMessage + typeString + printFromTo);
                                                } else {
                                                    logger.log(successMessage + typeString + appendToSuccessMessage + printFromTo);
                                                }
                                            }
                                            cb();
                                        }
                                    );
                                }
                            }
                        );
                    });
                });
            } else {
                logger.log(successMessageAvoidedFileOverwrite + printFromToOriginal);
                cb();
            }
        };

        const done = function (warningsEncountered) {
            if (!warningsEncountered) {
                return;
            }

            if (warningsEncountered === 1) {
                logger.warn('\nEncountered ' + warningsEncountered + ' warning. Please check.');
            } else {
                logger.warn('\nEncountered ' + warningsEncountered + ' warnings. Please check.');
            }
            logger.error('Error: Please resolve the above mentioned warnings. Exiting with code 1.');
            // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
            process.exit(1);
        };

        if (copyFiles.length) {
            logger.log(
                chalk.blue('\nStarting copy operation in "' + (mode || 'default') + '" mode:') +
                (overwriteIfFileAlreadyExists ? chalk.yellow(' (overwrite option is on)') : '')
            );

            async.eachLimit(
                copyFiles,
                8,
                function (copyFile, callback) {
                    // "copyFile" would be "undefined" when copy operation is not applicable
                    // in current "mode" for the given file
                    if (copyFile && typeof copyFile === 'object') {
                        doCopyFile(copyFile, function () {
                            callback();
                        });
                    } else {
                        return callback();
                    }
                },
                function () {
                    done(warningsEncountered);
                }
            );
        } else {
            logger.warn('No instructions applicable for copy operation.');
        }
    }
};

module.exports = main;
