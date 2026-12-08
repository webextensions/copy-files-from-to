module.exports = {
    test: {
        // Provides describe / it / expect as globals, since test/test.js is CommonJS (Vitest can't be require()d)
        globals: true,

        // Only the test file: the other .js files under test/ are fixtures
        include: ['test/test.js'],

        testTimeout: 10000
    }
};
