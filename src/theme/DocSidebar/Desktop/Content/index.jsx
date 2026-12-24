import React from 'react';
import Content from '@theme-original/DocSidebar/Desktop/Content';
import SidebarHead from '@site/src/components/SidebarHead';

export default function ContentWrapper(props) {
  return (
    <>
      <SidebarHead />
      <Content {...props} />
    </>
  );
}
