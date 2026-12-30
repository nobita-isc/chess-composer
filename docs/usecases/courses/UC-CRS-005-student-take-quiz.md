# UC-CRS-005: Student Takes a Quiz

**Module:** courses | **Actor:** Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
A student answers the questions of a quiz item.

## Preconditions
- A quiz item with at least one question is open

## Main Flow
1. Student picks an answer and clicks "Check answer"
2. App says "Correct" and offers "Next question"
3. After the last question App says "You finished this quiz." and saves the item as finished

## Alternate Flows
- 1a. Nothing picked → "Pick an answer first"
- 2a. Wrong answer → "Not quite"; the student picks again, without a limit and without losing XP
- The quiz has no questions → "This quiz has no questions yet."; the item can be completed

## Postconditions
- The item is finished and gives its XP

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-019

## Related
- API: `PUT /api/my/content/:id/complete`
- UI: `lesson-quiz.js`
