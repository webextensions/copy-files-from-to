const globals = require('globals');

const eslintConfigIronplateNode = require('eslint-config-ironplate/node.js').default;

module.exports = [
    {
        ignores: [
            'test/**/*.js',
            '!test/test.js'
        ]
    },

    ...eslintConfigIronplateNode,

    {
        languageOptions: {
            sourceType: 'commonjs',
            globals: {
                ...globals.node
            }
        }
    },

    {
        files: ['test/test.js'],
        languageOptions: {
            globals: {
                ...globals.mocha
            }
        },
        rules: {
            // Keep the hand-aligned columns in the path.join(...) blocks
            '@stylistic/no-multi-spaces': 'off',

            // Mocha passes its context as `this` (eg: `this.timeout()`)
            'unicorn/no-this-outside-of-class': 'off'
        }
    }
];
