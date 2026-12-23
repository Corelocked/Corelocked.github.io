import React, { useState } from 'react';
import './Skills.css';
import '../components/Animations.css';
import useScrollReveal from '../hooks/useScrollReveal';
import { icons, skillCategories } from '../data/skills';

export { icons, skillCategories };

const Skills = () => {
  const [activeCategory, setActiveCategory] = useState('all');
  const [headerRef, isHeaderVisible] = useScrollReveal({ threshold: 0.2 });
  const [gridRef, isGridVisible] = useScrollReveal({ threshold: 0.1 });

  // Attach category metadata once so chip styles are accurate and stable.
  const categorizedSkills = skillCategories.flatMap((cat) =>
    cat.skills.map((skill) => ({
      ...skill,
      categoryId: cat.id,
      categoryColor: cat.color,
      categoryGradient: cat.gradient,
    }))
  );

  const allSkills = activeCategory === 'all'
    ? categorizedSkills
    : categorizedSkills.filter((skill) => skill.categoryId === activeCategory);

  return (
    <section id="skills" className="skills">
      <div className="container">
        {/* Section Header */}
        <div
          ref={headerRef}
          className={`skills-header scroll-reveal fade-up ${isHeaderVisible ? 'visible' : ''}`}
        >
          <span className="section-label">
            Expertise
          </span>
          <h2 className="section-title">
            Full-Stack Web <span className="gradient-text">Toolkit</span>
          </h2>
          <p className="section-subtitle">
            I build responsive interfaces, backend services, CMS storefronts, and data workflows with these tools.
          </p>
        </div>

        {/* Category Tabs */}
        <div className="skills-tabs">
          <button
            className={`tab-btn ${activeCategory === 'all' ? 'active' : ''}`}
            onClick={() => setActiveCategory('all')}
          >
            All
          </button>
          {skillCategories.map((category) => (
            <button
              key={category.id}
              className={`tab-btn ${activeCategory === category.id ? 'active' : ''}`}
              onClick={() => setActiveCategory(category.id)}
            >
              {category.name}
            </button>
          ))}
        </div>

        {/* Creative Skills Grid */}
        <div
          ref={gridRef}
          className={`skills-chip-grid ${isGridVisible ? 'visible' : ''}`}
        >
          {allSkills.map((skill, index) => {
            return (
              <div
                key={`${skill.categoryId}-${skill.name}-${index}`}
                className="skill-chip"
                style={{ animationDelay: `${index * 0.04}s` }}
              >
                <div className="chip-icon-container">
                  <div className="chip-icon">
                    {icons[skill.iconKey]}
                  </div>
                </div>
                
                <div className="chip-label">{skill.name}</div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Skills;
