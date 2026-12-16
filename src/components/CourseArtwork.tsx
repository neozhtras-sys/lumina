import { Braces, Code2, Database, GitBranch, Table2 } from 'lucide-react';
import '../academic.css';

export default function CourseArtwork({ kind, large = false }: { kind: string; large?: boolean }) {
  return <div className={`course-art art-${kind} academic-art ${large ? 'art-large' : ''}`} aria-hidden="true">
    <span className="art-orbit orbit-one"/><span className="art-orbit orbit-two"/>
    {kind === 'design' ? <>
      <div className="academic-editor oop-editor"><div className="academic-editor-bar"><i/><i/><i/><span>Student.java</span></div><div className="academic-code"><span><b>public class</b> Student {'{'}</span><span>&nbsp; <b>private</b> String name;</span><span>&nbsp; <b>private</b> List&lt;Course&gt; courses;</span><span>&nbsp;</span><span>&nbsp; <b>public void</b> enroll(Course c) {'{'}</span><span>&nbsp; &nbsp; courses.add(c);</span><span>&nbsp; {'}'}</span><span>{'}'}</span></div></div>
      <span className="academic-cover-badge"><Braces size={22}/></span><span className="academic-cover-label">CLASSES &amp; OBJECTS</span>
    </> : kind === 'react' ? <>
      <div className="academic-editor advanced-editor"><div className="academic-editor-bar"><i/><i/><i/><span>AsyncService.java</span></div><div className="academic-code"><span><b>CompletableFuture</b>&lt;Result&gt;</span><span>&nbsp; future = supplyAsync(() <b>-&gt;</b> {'{'}</span><span>&nbsp; &nbsp; <b>return</b> repository.fetch();</span><span>&nbsp; {'}'});</span><span>&nbsp;</span><span>future.thenApply(this::transform)</span><span>&nbsp; .thenAccept(this::save);</span></div></div>
      <span className="academic-cover-badge"><GitBranch size={22}/></span><span className="academic-cover-label">GENERICS · CONCURRENCY</span>
    </> : kind === 'brand' ? <>
      <div className="academic-mobile-code"><span>main.dart</span><code>MaterialApp(<br/>&nbsp; home: CourseList(),<br/>);</code><small>ONE CODEBASE</small><div><span>Android</span><span>iOS</span></div></div>
      <div className="academic-phone"><span className="academic-phone-speaker"/><strong>Мои дисциплины</strong><div className="phone-course"><span/><div/><div/></div><div className="phone-course"><span/><div/><div/></div><div className="phone-course"><span/><div/><div/></div><span className="phone-navigation"><i/><i/><i/></span></div>
      <span className="academic-cover-label">FLUTTER / DART</span>
    </> : kind === 'python' ? <>
      <div className="academic-database"><div className="database-title"><Table2 size={12}/><span>enrollments</span><small>SQL</small></div><div className="database-grid"><b>student_id</b><b>course_id</b><b>status</b><span>1001</span><span>OOP</span><span>active</span><span>1002</span><span>DB</span><span>active</span><span>1003</span><span>WEB</span><span>done</span></div><code>SELECT * FROM enrollments;</code></div>
      <span className="academic-cover-badge"><Database size={21}/></span><span className="academic-cover-label">RELATIONS · QUERIES</span>
    </> : kind === 'marketing' ? <>
      <div className="academic-editor web-editor"><div className="academic-editor-bar"><i/><i/><i/><span>localhost:5173</span></div><div className="academic-browser"><div className="browser-mini-nav"><span>&lt;/&gt;</span><i/><i/><i/></div><div className="browser-preview"><span>WEB DEVELOPMENT</span><strong>Client <em>↔</em> Server</strong><div><span>React</span><span>REST API</span></div><code>GET /api/courses → 200 OK</code></div></div></div>
      <span className="academic-cover-badge"><Code2 size={21}/></span><span className="academic-cover-label">HTTP · COMPONENTS · API</span>
    </> : <>
      <div className="academic-algorithms"><span>BINARY SEARCH</span><div className="algorithm-tree"><i>8</i><div><i>4</i><i>12</i></div><div><i>2</i><i>6</i><i>10</i><i>14</i></div></div><code>O(log n)</code></div><span className="academic-cover-label">DATA STRUCTURES</span>
    </>}
  </div>;
}
