export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'perf',
        'refactor',
        'docs',
        'build',
        'ci',
        'test',
        'chore',
      ],
    ],
    'subject-case': [0],
    'header-max-length': [2, 'always', 72],
  },
};
