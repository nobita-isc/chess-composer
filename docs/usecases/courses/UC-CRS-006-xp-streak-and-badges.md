# UC-CRS-006: XP, Streak and Badges

**Module:** courses | **Actor:** Student, System | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
The system rewards finished items and regular work. These are not the points of weekly exercises.

## Preconditions
- Student finishes an item (UC-CRS-004)

## Main Flow
1. System adds the XP of the item, if the student never got it
2. System counts today for the streak, also for a repeated item
3. System adds new badges
4. "My courses" shows XP and streak

## Alternate Flows
- 1a. The item was finished before → 0 XP
- 2a. The last active day was yesterday → streak + 1; earlier → streak starts at 1; today → unchanged

## Postconditions
- `student_gamification` updated

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-019, BR-020

## Related
- API: `PUT /api/my/content/:id/complete`, `GET /api/my/gamification`
- UI: `student-courses-page.js`; badges are not shown yet
