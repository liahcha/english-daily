import { useMemo } from 'react';
import type { Course, DailyContent } from '@routine/core';
import { useRoutineStore } from '../store/useRoutineStore';

export function useActiveContent(): {
  course: Course;
  otherCourse: Course;
  content: DailyContent | null;
  otherContent: DailyContent | null;
  courseHistory: DailyContent[];
} {
  const course = useRoutineStore((s) => s.profile.course);
  const selectedDateKey = useRoutineStore((s) => s.selectedDateKey);
  const contents = useRoutineStore((s) => s.contents);

  const otherCourse: Course = course === 'ipteu' ? 'gwiteu' : 'ipteu';

  return useMemo(() => {
    const courseHistory = contents
      .filter((c) => c.course === course)
      .sort((a, b) => b.date.localeCompare(a.date));

    const otherHistory = contents
      .filter((c) => c.course === otherCourse)
      .sort((a, b) => b.date.localeCompare(a.date));

    const content =
      courseHistory.find((c) => c.date === selectedDateKey) ?? courseHistory[0] ?? null;
    const otherContent =
      otherHistory.find((c) => c.date === selectedDateKey) ?? otherHistory[0] ?? null;

    return { course, otherCourse, content, otherContent, courseHistory };
  }, [contents, course, otherCourse, selectedDateKey]);
}
