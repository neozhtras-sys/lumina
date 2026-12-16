import { describe, expect, it } from 'vitest';
import { courseEntryHref, getResumeLesson } from './course';
import type { Course, User } from '../types';

const course={id:'oop',modules:[{id:'module',title:'Основы',lessons:[{id:'one',title:'Классы',type:'text',duration:10},{id:'two',title:'Объекты',type:'text',duration:10}]}]} as Course;
const user={completedLessons:[],lastLesson:{courseId:'oop',lessonId:'two'}} as unknown as User;
describe('Resume learning',()=>{
  it('returns to the saved unfinished lesson',()=>expect(courseEntryHref(course,user)).toBe('/course/oop?lesson=two'));
  it('skips an already completed saved lesson',()=>expect(getResumeLesson(course,{...user,completedLessons:['two']})?.id).toBe('one'));
  it('ignores saved lessons from another course',()=>expect(getResumeLesson(course,{...user,lastLesson:{courseId:'web',lessonId:'two'}})?.id).toBe('one'));
  it('handles empty courses without invalid lesson links',()=>expect(courseEntryHref({...course,modules:[]},user)).toBe('/course/oop'));
});
