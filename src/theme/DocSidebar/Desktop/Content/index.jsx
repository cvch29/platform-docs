import React from 'react';
import Content from '@theme-original/DocSidebar/Desktop/Content';
import SidebarFooter from '@site/src/components/SidebarFooter';

export default function ContentWrapper(props) {
  return (
    <>
      <Content {...props} />
      <SidebarFooter />
    </>
  );
}
