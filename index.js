#!/usr/bin/env node

// To debug:
//     $ node --inspect-brk ./index.js --config test/<test-name>/copy-files-from-to.json

const path = require('node:path'),
    fs = require('node:fs');

const unixify = require('unixify');
const cjson = require('cjson');

const utils = require('./utils.js');
const logger = utils.logger;
const chalk = logger.chalk;

const yargs = require('yargs');
const { hideBin } = require('yargs/helpers');

const argv = yargs(hideBin(process.argv))
    .help(false)
    .version(false)
    .parse();

const main = require('./main.js');

const paramHelp = argv.h || argv.help,
    paramVersion = argv.v || argv.version,
    paramVerbose = argv.verbose,
    paramSilent = argv.silent,
    paramOutdated = argv.outdated,
    paramWhenFileExists = argv.whenFileExists;

const packageJson = require('./package.json');

const nodeVersion = process.versions.node;

const cwd = unixify(process.cwd());

if (paramSilent) {
    logger.log = function () {};
    logger.info = function () {};
    logger.success = function () {};
}

if (require.main === module) {
    const showHelp = function () {
        logger.log([
            '',
            chalk.bold('Usage:'),
            '  copy-files-from-to [--config <config-file>] [--mode <mode-name>] [...]',
            '',
            chalk.bold('Examples:'),
            '  copy-files-from-to',
            '  copy-files-from-to --config copy-files-from-to.json',
            '  copy-files-from-to --mode production',
            '  copy-files-from-to -h',
            '  copy-files-from-to --version',
            '',
            chalk.bold('Options:'),
            '     --config <config-file-path>     Path to configuration file',
            '                                     When unspecified, it looks for:',
            '                                         1) copy-files-from-to.cjson',
            '                                         2) copy-files-from-to.json',
            '                                         3) package.json',
            '     --mode <mode-name>              Mode to use for copying the files',
            '                                     When unspecified, it uses "default" mode',
            '     --when-file-exists <operation>  Override "whenFileExists" setting specified in configuration file',
            '                                     <operation> can be "notify-about-available-change" or "overwrite" or "do-nothing"',
            '     --outdated                      Notify about outdated parts of the configuration file',
            '                                     (takes cue from "latest" property, wherever specified)',
            '     --verbose                       Verbose logging',
            '     --silent                        Reduced logging (log only warnings and errors)',
            '  -v --version                       Output the version number',
            '  -h --help                          Show help',
            ''
        ].join('\n'));
    };

    if (paramHelp) {
        showHelp();
        // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
        process.exit(0);
    }

    if (paramVersion || paramVerbose) {
        logger.log(packageJson.name + ' version: ' + packageJson.version);
        logger.log('Node JS version: ' + nodeVersion);
        if (paramVersion) {
            // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
            process.exit(0);
        }
    }

    let configFile = argv.config;
    if (!configFile) {
        if (fs.existsSync(path.resolve(cwd, 'copy-files-from-to.cjson'))) {
            configFile = 'copy-files-from-to.cjson';
        } else if (fs.existsSync(path.resolve(cwd, 'copy-files-from-to.json'))) {
            configFile = 'copy-files-from-to.json';
        } else if (fs.existsSync(path.resolve(cwd, 'package.json'))) {
            configFile = 'package.json';
        } else {
            logger.error(
                '\n' +
                chalk.bold('Error:') + ' Please ensure that you have passed correct arguments. Exiting with error (code 1).'
            );
            showHelp();
            // eslint-disable-next-line n/no-process-exit -- CLI exits with a status code on purpose
            process.exit(1);
        }
    }

    let configFileSource;

    if (configFile.indexOf('/') === 0 || configFile.indexOf('\\') === 0) { // readListFromFile has an absolute path
        configFileSource = configFile;
    } else { // readListFromFile has a relative path
        configFileSource = path.resolve(cwd, configFile);
    }
    const configFileSourceDirectory = unixify(path.dirname(configFileSource));

    let cjsonText;
    try {
        logger.info('Reading copy instructions from file ' + utils.getRelativePath(cwd, configFileSource));
        cjsonText = fs.readFileSync(configFileSource, 'utf8');
        cjsonText = utils.stripBom(cjsonText);
    } catch (e) {
        utils.exitWithError(e, 'Error in reading file: ' + configFileSource);
    }

    let copyFiles = [],
        copyFilesSettings = {};
    try {
        const cjsonData = cjson.parse(cjsonText);
        if (cjsonData instanceof Object) {
            if (Array.isArray(cjsonData.copyFiles)) {
                copyFiles = cjsonData.copyFiles;
            }
            if (cjsonData.copyFilesSettings instanceof Object) {
                copyFilesSettings = cjsonData.copyFilesSettings;
            }
        }
    } catch (e) {
        utils.exitWithError(e, 'Invalid (C)JSON data:\n    ' + cjsonText.replaceAll('\n', '\n    '));
    }

    main({
        paramVerbose,
        paramOutdated,
        paramWhenFileExists,
        cwd,
        copyFiles,
        copyFilesSettings,
        configFileSourceDirectory,
        mode: argv.mode
    });
}

module.exports = main;
